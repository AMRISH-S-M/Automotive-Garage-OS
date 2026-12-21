from email.message import EmailMessage
import smtplib
import uuid

import httpx

from app.core.config import settings

RESEND_API_URL = "https://api.resend.com/emails"


class EmailSendError(RuntimeError):
    """Raised when sending an email fails."""


def _send_via_smtp(
    *,
    to: list[str],
    subject: str,
    html: str,
    text: str | None = None,
    reply_to: str | None = None,
) -> dict:
    host = settings.smtp_host.strip()
    user = settings.smtp_user.strip()
    password = settings.smtp_password.strip()
    sender = (settings.smtp_from or user).strip()

    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = ", ".join(to)
    msg["Subject"] = subject
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(text or html)
    msg.add_alternative(html, subtype="html")

    try:
        with smtplib.SMTP_SSL(host, settings.smtp_port or 465, timeout=15) as server:
            server.login(user, password)
            server.send_message(msg)
    except Exception as exc:
        raise EmailSendError(f"SMTP error: {exc}") from exc

    return {"id": f"smtp-{uuid.uuid4().hex[:12]}"}


def send_email(
    *,
    to: str | list[str],
    subject: str,
    html: str,
    text: str | None = None,
    reply_to: str | None = None,
) -> dict:
    """Send a transactional email via Gmail/SMTP (preferred if configured) or Resend."""
    recipients = [to] if isinstance(to, str) else list(to)

    if settings.smtp_host.strip() and settings.smtp_user.strip() and settings.smtp_password.strip():
        return _send_via_smtp(
            to=recipients,
            subject=subject,
            html=html,
            text=text,
            reply_to=reply_to,
        )

    api_key = settings.resend_api_key.strip()
    sender = (settings.email_from or settings.smtp_from).strip()

    if not api_key:
        raise EmailSendError(
            "Neither SMTP (SMTP_HOST/SMTP_USER/SMTP_PASSWORD) nor RESEND_API_KEY is configured in backend/.env"
        )
    if not sender:
        raise EmailSendError("EMAIL_FROM is not configured in backend/.env")

    payload: dict = {
        "from": sender,
        "to": recipients,
        "subject": subject,
        "html": html,
    }
    if text:
        payload["text"] = text
    if reply_to:
        payload["reply_to"] = reply_to

    try:
        response = httpx.post(
            RESEND_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=15.0,
        )
    except httpx.HTTPError as exc:
        raise EmailSendError(f"Network error contacting Resend: {exc}") from exc

    if response.status_code >= 400:
        detail = response.text
        try:
            data = response.json()
            detail = data.get("message") or data.get("error") or detail
        except ValueError:
            pass
        raise EmailSendError(f"Resend API error ({response.status_code}): {detail}")

    return response.json()
