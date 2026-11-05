"""Email delivery behind a provider-agnostic interface (same idea as app.services.sms).

ERP code only calls `EmailSender.send`. EMAIL_PROVIDER picks the service:
- console: development, the email is printed to the server log,
- resend: Resend (resend.com); needs your own domain to reach anyone but yourself,
- smtp: any SMTP server, e.g. a Gmail account with an app password while there is no domain.
"""

import html
import logging
import re
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from typing import Protocol

import httpx

from app.core.config import get_settings

log = logging.getLogger("annadata.email")


class EmailSender(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


class ConsoleEmailSender:
    """Development only: prints the email to the server log instead of sending it."""

    def send(self, to: str, subject: str, body: str) -> None:
        log.warning("DEV EMAIL to %s — %s\n%s", to, subject, body)


_URL = re.compile(r"https?://\S+")


def html_body(subject: str, body: str) -> str:
    """The plain-text email as a simple branded page; a line that is just a link becomes a button."""
    parts = []
    for para in body.strip().split("\n\n"):
        lines = []
        for line in para.split("\n"):
            if _URL.fullmatch(line.strip()):
                url = html.escape(line.strip(), quote=True)
                lines.append(
                    f'<a href="{url}" style="display:inline-block;margin:6px 0;padding:12px 22px;border-radius:8px;'
                    f'background:#1F7A3F;color:#ffffff;font-weight:600;text-decoration:none">Open link</a>'
                    f'<br><span style="font-size:12px;color:#5B6652;word-break:break-all">{url}</span>'
                )
            else:
                lines.append(
                    _URL.sub(lambda m: f'<a href="{m[0]}" style="color:#145C2F">{m[0]}</a>', html.escape(line))
                )
        parts.append(f'<p style="margin:0 0 16px">{"<br>".join(lines)}</p>')
    return (
        '<div style="background:#F6F8F3;padding:32px 16px;font-family:Inter,Segoe UI,Arial,sans-serif;color:#171C14">'
        '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;'
        'border:1px solid #DCE0D6">'
        '<div style="background:#145C2F;padding:18px 28px;color:#ffffff;font-size:18px;font-weight:700">'
        'Annadata <span style="color:#F5B841">360</span></div>'
        f'<div style="padding:28px;font-size:15px;line-height:1.6"><h1 style="font-size:20px;margin:0 0 16px">'
        f"{html.escape(subject)}</h1>{''.join(parts)}</div></div></div>"
    )


class ResendEmailSender:
    """Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).

    A failed send is logged, never raised: a sign-up or reset must not fail because the email service is down.
    While testing without your own domain, Resend only delivers from onboarding@resend.dev to the email address
    of the Resend account itself.
    """

    URL = "https://api.resend.com/emails"

    def __init__(self, api_key: str, sender: str):
        self.api_key = api_key
        self.sender = sender

    def send(self, to: str, subject: str, body: str) -> None:
        try:
            res = httpx.post(
                self.URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "from": self.sender,
                    "to": [to],
                    "subject": subject,
                    "text": body,
                    "html": html_body(subject, body),
                },
                timeout=10,
            )
            if res.status_code >= 400:
                log.error("Resend refused the email to %s (%s): %s", to, res.status_code, res.text[:300])
        except httpx.HTTPError as err:
            log.error("Couldn't reach Resend for the email to %s: %s", to, err)


class SmtpEmailSender:
    """Any SMTP server. While testing without a domain: a Gmail account with an app password (smtp.gmail.com,
    port 587, about 500 emails a day, free). Later the same settings work for Brevo, Amazon SES and others.
    Like Resend, a failed send is logged, never raised."""

    def __init__(self, host: str, port: int, username: str, password: str, sender: str):
        self.host, self.port, self.username, self.password, self.sender = host, port, username, password, sender

    def send(self, to: str, subject: str, body: str) -> None:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = self.sender, to, subject
        msg.set_content(body)
        msg.add_alternative(html_body(subject, body), subtype="html")
        try:
            with smtplib.SMTP(self.host, self.port, timeout=15) as smtp:
                smtp.starttls()
                smtp.login(self.username, self.password)
                smtp.send_message(msg)
        except (smtplib.SMTPException, OSError) as err:
            log.error("SMTP couldn't send the email to %s: %s", to, err)


def get_email_sender() -> EmailSender:
    settings = get_settings()
    if settings.email_provider == "console":
        return ConsoleEmailSender()
    if settings.email_provider == "smtp":
        if not (settings.smtp_host and settings.smtp_username and settings.smtp_password):
            raise RuntimeError("EMAIL_PROVIDER=smtp needs SMTP_HOST, SMTP_USERNAME and SMTP_PASSWORD")
        # Gmail only sends from the account's own address: keep EMAIL_FROM's name ("Annadata 360"), and use its
        # address only when it's a real one of yours (not Resend's test sender).
        name, address = parseaddr(settings.email_from)
        if not address or address.endswith("@resend.dev"):
            address = settings.smtp_username
        return SmtpEmailSender(
            settings.smtp_host,
            settings.smtp_port,
            settings.smtp_username,
            settings.smtp_password,
            formataddr((name or "Annadata 360", address)),
        )
    if settings.email_provider == "resend":
        if not settings.resend_api_key:
            raise RuntimeError("EMAIL_PROVIDER=resend needs RESEND_API_KEY")
        return ResendEmailSender(settings.resend_api_key, settings.email_from)
    raise RuntimeError(f"Unknown EMAIL_PROVIDER: {settings.email_provider}")
