from dataclasses import dataclass
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.session import RevokedSession
from app.models.core import Branch
from app.models.auth import AuditLog, User, UserBranchAccess

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "super_admin": {
        "branches:read", "branches:write", "users:read", "users:write",
        "audit:read", "jobs:read", "jobs:write", "customers:read", "customers:write",
        "inventory:read", "inventory:write", "billing:read", "billing:write", "state:sync",
    },
    "business_admin": {
        "branches:read", "branches:write", "users:read", "users:write",
        "audit:read", "jobs:read", "jobs:write", "customers:read", "customers:write",
        "inventory:read", "inventory:write", "billing:read", "billing:write", "state:sync",
    },
    "branch_admin": {
        "branches:read", "users:read", "users:write", "audit:read",
        "jobs:read", "jobs:write", "customers:read", "customers:write",
        "inventory:read", "inventory:write", "billing:read", "billing:write", "state:sync",
    },
    "service_advisor": {
        "branches:read", "jobs:read", "jobs:write", "customers:read", "customers:write",
        "inventory:read", "billing:read", "state:sync",
    },
    "workshop_manager": {
        "branches:read", "jobs:read", "jobs:write", "customers:read",
        "inventory:read", "inventory:write", "billing:read", "state:sync",
    },
    "parts_store": {
        "branches:read", "jobs:read", "inventory:read", "inventory:write", "state:sync",
    },
    "billing": {
        "branches:read", "jobs:read", "customers:read", "billing:read", "billing:write", "state:sync",
    },
    "accounts_finance": {
        "branches:read", "jobs:read", "customers:read", "billing:read", "billing:write", "audit:read", "state:sync",
    },
    "technician": {
        "branches:read", "jobs:read", "jobs:write", "inventory:read", "state:sync",
    },
    "customer": {
        "branches:read", "portal:read", "state:sync",
    },
    "portal_user": {
        "branches:read", "portal:read", "state:sync",
    },
}


@dataclass
class AuthContext:
    user: User
    branch_ids: list[str]
    permissions: set[str]
    session_id: str = ""

    @property
    def is_org_wide(self) -> bool:
        return self.user.role_key in {"super_admin", "business_admin"}


def get_current_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub") or not payload.get("jti") or db.get(RevokedSession, payload["jti"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user = db.get(User, payload["sub"])
    if not user or not user.is_active or payload.get("org_id") != user.organization_id or payload.get("role") != user.role_key:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is inactive or not found")

    scope = select(Branch.id).where(Branch.organization_id == user.organization_id)
    if user.role_key not in {"super_admin", "business_admin"}:
        scope = scope.join(UserBranchAccess).where(UserBranchAccess.user_id == user.id)
    branch_ids = list(db.scalars(scope))
    perms = ROLE_PERMISSIONS.get(user.role_key, set())
    return AuthContext(user=user, branch_ids=branch_ids, permissions=perms, session_id=payload["jti"])


def require_permission(permission: str):
    def dependency(auth: AuthContext = Depends(get_current_auth)) -> AuthContext:
        if permission == "portal:read" and "jobs:read" in auth.permissions:
            return auth
        if permission not in auth.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{auth.user.role_key}' lacks permission '{permission}'",
            )
        return auth

    return dependency


def assert_branch_access(auth: AuthContext, branch_id: str) -> None:
    if branch_id not in auth.branch_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied for branch '{branch_id}'",
        )


def record_audit(
    db: Session,
    auth: AuthContext,
    action: str,
    entity_type: str,
    entity_id: str = "",
    branch_id: str = "ALL",
    details: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            organization_id=auth.user.organization_id,
            branch_id=branch_id,
            actor_user_id=auth.user.id,
            actor_role=auth.user.role_key,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details or {},
        )
    )
