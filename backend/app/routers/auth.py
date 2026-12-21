import uuid
from app.core.security import decode_access_token
from app.models.core import WorkspaceRecord
from app.routers.operations import stamp
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import (
    bearer_scheme,
    ROLE_PERMISSIONS,
    AuthContext,
    assert_branch_access,
    get_current_auth,
    record_audit,
    require_permission,
)
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.auth import AuditLog, User, UserBranchAccess

router = APIRouter(prefix="/api", tags=["auth"])


class LoginIn(BaseModel):
    role_key: str | None = None
    email: str
    password: str


class RegisterIn(BaseModel):
    email: str
    full_name: str
    password: str
    branch_id: str = "BR-01"


class CreateUserIn(BaseModel):
    email: str
    full_name: str
    password: str
    role_key: str
    branch_ids: list[str]


class UserStatusIn(BaseModel):
    is_active: bool


def _serialize_user(user: User, branch_ids: list[str]) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "fullName": user.full_name,
        "roleKey": user.role_key,
        "isActive": user.is_active,
        "branchIds": branch_ids,
        "permissions": sorted(ROLE_PERMISSIONS.get(user.role_key, set())),
    }


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="Email is already registered")
    from app.models.core import Customer, Branch
    if db.scalar(select(Customer.id).where(Customer.email == email)):
        raise HTTPException(409, "Existing customer records require staff account provisioning")
    branch = db.get(Branch, body.branch_id)
    if not branch or branch.organization_id != "ORG-01":
        raise HTTPException(404, "Unknown branch")
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    user = User(
        id=f"USR-{uuid.uuid4().hex[:8].upper()}",
        organization_id="ORG-01",
        email=email,
        full_name=body.full_name.strip(),
        password_hash=hash_password(body.password),
        role_key="customer",
        is_active=True,
    )
    db.add(user)
    db.flush()
    db.add(UserBranchAccess(user_id=user.id, branch_id=body.branch_id))
    db.add(
        AuditLog(
            organization_id="ORG-01",
            branch_id=body.branch_id,
            actor_user_id=user.id,
            actor_role="customer",
            action="auth.register",
            entity_type="user",
            entity_id=user.id,
            details={"email": email},
        )
    )
    db.commit()

    token = create_access_token({"sub": user.id, "role": user.role_key, "org_id": user.organization_id})
    return {"accessToken": token, "tokenType": "bearer", "user": _serialize_user(user, [body.branch_id])}


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if body.role_key is not None and body.role_key != user.role_key:
        raise HTTPException(status_code=403, detail="Choose the workspace assigned to your account.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account has been deactivated")

    branch_ids = list(db.scalars(select(UserBranchAccess.branch_id).where(UserBranchAccess.user_id == user.id)).all())
    token = create_access_token({"sub": user.id, "role": user.role_key, "org_id": user.organization_id})
    db.add(WorkspaceRecord(kind="access:"+decode_access_token(token)["jti"],title=user.id,
                           branch_name=branch_ids[0] if branch_ids else "ALL",payload={"login":stamp()}))

    db.add(
        AuditLog(
            organization_id=user.organization_id,
            branch_id=branch_ids[0] if branch_ids else "ALL",
            actor_user_id=user.id,
            actor_role=user.role_key,
            action="auth.login",
            entity_type="user",
            entity_id=user.id,
            details={"email": email},
        )
    )
    db.commit()
    return {"accessToken": token, "tokenType": "bearer", "user": _serialize_user(user, branch_ids)}


@router.post("/auth/logout")
def logout(auth: AuthContext = Depends(get_current_auth), credentials=Depends(bearer_scheme), db: Session = Depends(get_db)):
    import time
    from sqlalchemy import delete
    from app.core.security import decode_access_token
    from app.models.session import RevokedSession
    payload = decode_access_token(credentials.credentials)
    db.execute(delete(RevokedSession).where(RevokedSession.expires < int(time.time())))
    db.add(RevokedSession(id=payload["jti"], expires=payload["exp"]))
    session = db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind == "access:"+auth.session_id).with_for_update())
    if session:
        session.payload = {**session.payload, "logout": stamp()}
        session.notes = ""
    record_audit(db, auth, "auth.logout", "user", auth.user.id)
    db.commit()
    return {"signedOut": True}


@router.get("/auth/me")
def get_me(auth: AuthContext = Depends(get_current_auth)):
    return _serialize_user(auth.user, auth.branch_ids)


@router.get("/users")
def list_users(auth: AuthContext = Depends(require_permission("users:read")), db: Session = Depends(get_db)):
    users = db.scalars(select(User).where(User.organization_id == auth.user.organization_id).order_by(User.created_at.asc())).all()
    results = []
    for u in users:
        u_branches = list(db.scalars(select(UserBranchAccess.branch_id).where(UserBranchAccess.user_id == u.id)).all())
        if auth.is_org_wide or any(b in auth.branch_ids for b in u_branches):
            results.append(_serialize_user(u, u_branches))
    return results


@router.post("/users", status_code=201)
def create_user(
    body: CreateUserIn,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    if body.role_key not in ROLE_PERMISSIONS:
        raise HTTPException(status_code=400, detail="Unknown role_key")
    if not auth.is_org_wide and body.role_key in {"business_admin", "super_admin"}:
        raise HTTPException(status_code=403, detail="Cannot create an organization-wide account")
    if body.role_key == "super_admin" and auth.user.role_key != "super_admin":
        raise HTTPException(status_code=403, detail="Only Super Admin can create Super Admin accounts")
    for bid in body.branch_ids:
        assert_branch_access(auth, bid)

    email = body.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="Email is already registered")

    user = User(
        id=f"USR-{uuid.uuid4().hex[:8].upper()}",
        organization_id=auth.user.organization_id,
        email=email,
        full_name=body.full_name.strip(),
        password_hash=hash_password(body.password),
        role_key=body.role_key,
        is_active=True,
    )
    db.add(user)
    db.flush()
    for bid in body.branch_ids:
        db.add(UserBranchAccess(user_id=user.id, branch_id=bid))

    record_audit(
        db,
        auth,
        action="users.create",
        entity_type="user",
        entity_id=user.id,
        branch_id=body.branch_ids[0] if body.branch_ids else "ALL",
        details={"email": email, "role_key": body.role_key, "branch_ids": body.branch_ids},
    )
    db.commit()
    return _serialize_user(user, body.branch_ids)


@router.patch("/users/{user_id}/status")
def update_user_status(
    user_id: str,
    body: UserStatusIn,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    target = db.get(User, user_id)
    if not target or target.organization_id != auth.user.organization_id:
        raise HTTPException(status_code=404, detail="User not found")
    target_branches = list(db.scalars(select(UserBranchAccess.branch_id).where(UserBranchAccess.user_id == target.id)).all())
    if target.role_key in {"business_admin", "super_admin"} and auth.user.role_key != "super_admin":
        raise HTTPException(403, "Only a super admin can manage organization administrators")
    if not auth.is_org_wide and (not target_branches or not set(target_branches).issubset(auth.branch_ids)):
        raise HTTPException(status_code=403, detail="Cannot manage user outside your authorized branches")

    target.is_active = body.is_active
    record_audit(
        db,
        auth,
        action="users.status_change",
        entity_type="user",
        entity_id=target.id,
        branch_id=target_branches[0] if target_branches else "ALL",
        details={"is_active": body.is_active},
    )
    db.commit()
    return _serialize_user(target, target_branches)


@router.get("/audit-logs")
def list_audit_logs(auth: AuthContext = Depends(require_permission("audit:read")), db: Session = Depends(get_db)):
    stmt = select(AuditLog).where(AuditLog.organization_id == auth.user.organization_id).order_by(AuditLog.id.desc()).limit(100)
    rows = db.scalars(stmt).all()
    if not auth.is_org_wide:
        rows = [r for r in rows if r.branch_id in auth.branch_ids]
    return [
        {
            "id": r.id,
            "branchId": r.branch_id,
            "actorUserId": r.actor_user_id,
            "actorRole": r.actor_role,
            "action": r.action,
            "entityType": r.entity_type,
            "entityId": r.entity_id,
            "details": r.details,
            "createdAt": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
