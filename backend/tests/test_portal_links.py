"""Separate admin and vendor websites: email links point to the website the account uses."""

from app.core.config import get_settings
from app.modules.iam import service


def test_one_website_by_default(monkeypatch):
    monkeypatch.setattr(get_settings(), "erp_web_base_url", "https://erp.example.com/")
    monkeypatch.setattr(get_settings(), "erp_admin_web_base_url", "")
    assert service.invite_link("t", "platform") == "https://erp.example.com/accept-invite?token=t"
    assert service.invite_link("t", "vendor") == "https://erp.example.com/accept-invite?token=t"


def test_staff_links_go_to_the_admin_site(monkeypatch):
    monkeypatch.setattr(get_settings(), "erp_web_base_url", "https://vendor.example.com")
    monkeypatch.setattr(get_settings(), "erp_admin_web_base_url", "https://admin.example.com/")
    assert service.invite_link("t", "platform") == "https://admin.example.com/accept-invite?token=t"
    assert service.invite_link("t", "vendor") == "https://vendor.example.com/accept-invite?token=t"
    assert service.web_base_url("platform") == "https://admin.example.com"
    assert service.web_base_url("vendor") == "https://vendor.example.com"
