import time
import json
import smtplib
import ssl
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from webauthn import (generate_registration_options, generate_authentication_options,
                      verify_registration_response, verify_authentication_response,
                      options_to_json, base64url_to_bytes)
from webauthn.helpers import bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                     UserVerificationRequirement, AuthenticatorAttachment)
from app.core.auth import AuthContext, get_current_auth, require_permission, assert_branch_access, record_audit
from app.core.database import get_db
from app.models.core import WorkspaceRecord
from app.models.auth import User

router = APIRouter(prefix="/api/operations", tags=["Attendance and contact"])


def key(auth):
    return "access:" + auth.session_id


def stamp():
    return datetime.now(timezone.utc).isoformat()


def access_row(db, auth):
    row = db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind == key(auth)).with_for_update())
    if not row or row.title != auth.user.id:
        raise HTTPException(401, "Sign in again to start an attendance session")
    return row


class Activity(BaseModel):
    module: str = Field(min_length=1, max_length=80)


@router.post("/activity")
def activity(body: Activity, auth: AuthContext = Depends(get_current_auth), db: Session = Depends(get_db)):
    row = access_row(db, auth)
    if not row.payload.get("first"):
        row.payload = {**row.payload, "first": stamp(), "module": body.module}
        db.commit()
    return {"ok": True}


@router.get("/attendance")
def attendance(auth: AuthContext = Depends(get_current_auth), db: Session = Depends(get_db)):
    admin = "users:read" in auth.permissions
    query = select(WorkspaceRecord, User).join(User, User.id == WorkspaceRecord.title).where(
        WorkspaceRecord.kind.like("access:%"), User.organization_id == auth.user.organization_id)
    if not admin:
        query = query.where(User.id == auth.user.id)
    elif not auth.is_org_wide:
        query = query.where(WorkspaceRecord.branch_name.in_(auth.branch_ids))
    return [{**row.payload, "employee": user.full_name, "branch": row.branch_name}
            for row, user in db.execute(query.order_by(WorkspaceRecord.id.desc()).limit(250))]


def credential(db, auth):
    return db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind == "passkey",
                     WorkspaceRecord.title == auth.user.id).with_for_update())


@router.post("/device/{action}/options")
def options(action: Literal["enrol", "in", "out"], auth: AuthContext = Depends(require_permission("jobs:read")),
            db: Session = Depends(get_db)):
    row = access_row(db, auth)
    db.get(User, auth.user.id, with_for_update=True)
    saved = credential(db, auth)
    from app.core.config import settings
    rp = settings.rp_id
    if action == "enrol":
        if saved:
            raise HTTPException(409, "This account already has a registered device")
        opts = generate_registration_options(rp_id=rp, rp_name="Automotive Garage OS",
            user_id=auth.user.id.encode(), user_name=auth.user.email,
            authenticator_selection=AuthenticatorSelectionCriteria(
                authenticator_attachment=AuthenticatorAttachment.PLATFORM,
                user_verification=UserVerificationRequirement.REQUIRED))
    else:
        if not saved:
            raise HTTPException(409, "Register your device first")
        opts = generate_authentication_options(rp_id=rp, user_verification=UserVerificationRequirement.REQUIRED,
            allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(saved.payload["id"]))])
    data = json.loads(options_to_json(opts))
    row.notes = json.dumps([action, data["challenge"], time.time()+600])
    db.commit()
    return data


@router.post("/device/{action}/verify")
def verify(action: Literal["enrol", "in", "out"], body: dict,
           auth: AuthContext = Depends(require_permission("jobs:read")), db: Session = Depends(get_db)):
    from app.core.config import settings
    row = access_row(db, auth)
    if not row.notes:
        raise HTTPException(409, "Request a new challenge")
    expected, challenge, end = json.loads(row.notes)
    if expected != action or end < time.time():
        raise HTTPException(409, "Challenge expired")
    db.get(User, auth.user.id, with_for_update=True)
    saved = credential(db, auth)
    args = dict(credential=body, expected_challenge=base64url_to_bytes(challenge),
                expected_rp_id=settings.rp_id, expected_origin=settings.rp_origin, require_user_verification=True)
    try:
        if action == "enrol" and not saved:
            result = verify_registration_response(**args)
            db.add(WorkspaceRecord(kind="passkey", title=auth.user.id, payload={
                "id": bytes_to_base64url(result.credential_id), "key": bytes_to_base64url(result.credential_public_key),
                "counter": result.sign_count}))
        elif action != "enrol" and saved and body.get("id") == saved.payload["id"]:
            result = verify_authentication_response(**args, credential_public_key=base64url_to_bytes(saved.payload["key"]),
                                                     credential_current_sign_count=saved.payload["counter"])
            saved.payload = {**saved.payload, "counter": result.new_sign_count}
        else:
            raise ValueError()
    except Exception:
        raise HTTPException(400, "Device verification failed")
    if action != "enrol":
        punches = row.payload.get("punches", [])
        if action != ("out" if len(punches)%2 else "in"):
            raise HTTPException(409, "Check the previous punch direction")
        row.payload = {**row.payload,"punches": punches+[{"action":action,"at":stamp()}]}
    row.notes = ""
    record_audit(db, auth, "device."+action, "user", auth.user.id, row.branch_name)
    db.commit()
    return {"verified": True}


class Message(BaseModel):
    customer: str
    branch: str
    channel: Literal["WhatsApp","SMS","Email"]
    message: str = Field(min_length=1, max_length=1500)


@router.post("/send")
def send(body: Message, auth: AuthContext = Depends(require_permission("customers:write")), db: Session = Depends(get_db)):
    assert_branch_access(auth, body.branch)
    contact = db.scalar(select(WorkspaceRecord).where(
        WorkspaceRecord.kind=="directory:customers", WorkspaceRecord.title==body.customer,
        WorkspaceRecord.branch_name==body.branch, WorkspaceRecord.status=="Active"))
    person = contact.payload if contact else None
    if not person or person.get("branch")!=body.branch or person.get("channel") != body.channel or not person.get("consent"):
        raise HTTPException(403,"Save the customer’s consent for this channel first")
    from app.core.config import settings as cfg
    try:
        if body.channel == "Email":
            if not cfg.smtp_host or not cfg.smtp_from:
                raise HTTPException(503,"Email is not configured")
            mail = EmailMessage()
            mail["Subject"] = "Vehicle service update"
            mail["From"] = cfg.smtp_from
            mail["To"] = person["email"]
            mail.set_content(body.message)
            with smtplib.SMTP_SSL(cfg.smtp_host,cfg.smtp_port,timeout=12,context=ssl.create_default_context()) as server:
                server.login(cfg.smtp_user,cfg.smtp_password)
                server.send_message(mail)
        else:
            wa = body.channel == "WhatsApp"
            sender = cfg.whatsapp_from if wa else cfg.sms_from
            if not sender or not cfg.twilio_sid or not cfg.twilio_token:
                raise HTTPException(503,body.channel+" is not configured")
            phone = "".join(c for c in person["phone"] if c.isdigit())
            target = "+" + ("91" if len(phone)==10 else "") + phone
            prefix = "whatsapp:" if wa else ""
            response = httpx.post(f"https://api.twilio.com/2010-04-01/Accounts/{cfg.twilio_sid}/Messages.json",
                auth=(cfg.twilio_sid,cfg.twilio_token),timeout=12,
                data={"To":prefix+target,"From":prefix+sender,"Body":body.message})
            response.raise_for_status()
    except (httpx.HTTPError, OSError, ValueError, KeyError):
        raise HTTPException(502,"Provider did not confirm acceptance. Check the provider log before retrying.")
    record_audit(db, auth, "message.accepted", "customer", body.customer, body.branch, {"channel":body.channel})
    db.commit()
    return {"accepted":True}

