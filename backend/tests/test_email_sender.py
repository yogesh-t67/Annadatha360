"""The real email senders (Resend, SMTP), without sending anything."""

from app.core.config import get_settings
from app.services import email as email_service


class FakeSmtp:
    sent: list = []

    def __init__(self, host, port, timeout):
        self.host, self.port = host, port

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def starttls(self):
        pass

    def login(self, username, password):
        self.username = username

    def send_message(self, msg):
        FakeSmtp.sent.append(msg)


def test_smtp_sends_text_and_html_from_the_gmail_address(monkeypatch):
    s = get_settings()
    for key, value in {
        "email_provider": "smtp",
        "smtp_host": "smtp.gmail.com",
        "smtp_username": "annadata.test@gmail.com",
        "smtp_password": "abcd efgh ijkl mnop",
        "email_from": "Annadata 360 <onboarding@resend.dev>",
    }.items():
        monkeypatch.setattr(s, key, value)
    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSmtp)
    FakeSmtp.sent.clear()
    email_service.get_email_sender().send(
        "vendor@example.com", "Verify your email", "Hi\n\nhttps://erp.test/verify-email?token=abc"
    )
    [msg] = FakeSmtp.sent
    assert msg["From"] == "Annadata 360 <annadata.test@gmail.com>"  # Gmail only sends as itself
    assert msg["To"] == "vendor@example.com"
    html = msg.get_body(("html",)).get_content()
    assert "Open link" in html and "https://erp.test/verify-email?token=abc" in html
    assert "https://erp.test/verify-email?token=abc" in msg.get_body(("plain",)).get_content()


def test_smtp_failure_is_logged_not_raised(monkeypatch, caplog):
    class Down(FakeSmtp):
        def login(self, username, password):
            raise email_service.smtplib.SMTPAuthenticationError(535, b"bad app password")

    monkeypatch.setattr(email_service.smtplib, "SMTP", Down)
    sender = email_service.SmtpEmailSender("smtp.gmail.com", 587, "a@gmail.com", "x", "a@gmail.com")
    sender.send("vendor@example.com", "Hi", "Body")  # no exception
    assert "SMTP couldn't send" in caplog.text
