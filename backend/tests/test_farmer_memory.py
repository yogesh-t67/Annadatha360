"""One continuous conversation per farmer, remembered across days as short summaries; old full text deleted."""

import json
from datetime import timedelta

from app.core.security import utcnow
from app.jobs import summarize_conversations as job
from app.models import ChatMessage, ChatThread, ConversationDay, FarmerMemory
from tests.erp_helpers import API, headers
from tests.test_assistant import claude, farmer  # noqa: F401  (fixtures)

ASK = "/api/v1/assistant/messages"


def _system_text(request) -> str:
    return " ".join(block["text"] for block in request["system"])


def test_questions_carry_on_in_one_conversation(client, claude, farmer):  # noqa: F811
    headers_, _ = farmer
    first = client.post(ASK, headers=headers_, json={"message": "When to give urea to paddy?"}).json()
    second = client.post(ASK, headers=headers_, json={"message": "And how much per acre?"}).json()
    assert second["thread"]["id"] == first["thread"]["id"]  # no thread_id sent: the same conversation carries on
    sent = claude.requests[-1]["messages"]
    assert sent[0]["content"] == "When to give urea to paddy?" and sent[-1]["content"] == "And how much per acre?"


def _fake_summary(memory="Grows paddy on 2 acres in Tenali; asked about urea.", day_text="Asked when to give urea."):
    def summarizer_for(db, farmer_id):
        def run(system, user):
            assert "New conversation:" in user and "When to give urea" in user
            days = {line[1:11]: day_text for line in user.splitlines() if line.startswith("[")}
            return "```json\n" + json.dumps({"memory": memory, "days": days}) + "\n```"

        return run

    return summarizer_for


def test_nightly_summary_then_the_assistant_remembers(client, claude, farmer, db_session):  # noqa: F811
    headers_, _ = farmer
    client.post(ASK, headers=headers_, json={"message": "When to give urea to paddy?"})
    with db_session() as db:
        stats = job.run(db, _fake_summary())
        assert stats["summarised"] == 1
        memory = db.query(FarmerMemory).one()
        assert "Tenali" in memory.summary and memory.summarized_upto_id > 0
        day = db.query(ConversationDay).one()
        assert day.summary == "Asked when to give urea." and day.questions == 1
        assert job.run(db, _fake_summary())["summarised"] == 0  # nothing new: no AI call
    client.post(ASK, headers=headers_, json={"message": "Any rain this week?"})
    context = _system_text(claude.requests[-1])
    assert "What you remember about this farmer" in context and "Grows paddy on 2 acres in Tenali" in context
    assert "Asked when to give urea." in context


def test_old_full_text_is_deleted_only_once_summarised(client, claude, farmer, db_session, monkeypatch):  # noqa: F811
    headers_, _ = farmer
    client.post(ASK, headers=headers_, json={"message": "When to give urea to paddy?"})
    with db_session() as db:
        for m in db.query(ChatMessage):
            m.created_at = utcnow() - timedelta(days=40)
        db.commit()
        assert job.prune_old_messages(db, 30) == 0  # not summarised yet: kept
        job.run(db, _fake_summary())  # summarises, then deletes what is older than 30 days
        assert db.query(ChatMessage).count() == 0
        assert db.query(ConversationDay).count() == 1 and db.query(ChatThread).count() == 1


def test_a_failed_or_unusable_summary_deletes_nothing(client, claude, farmer, db_session):  # noqa: F811
    headers_, _ = farmer
    client.post(ASK, headers=headers_, json={"message": "When to give urea to paddy?"})
    with db_session() as db:
        for m in db.query(ChatMessage):
            m.created_at = utcnow() - timedelta(days=40)
        db.commit()
        job.run(db, lambda db, fid: lambda system, user: "sorry, no JSON")
        assert db.query(ChatMessage).count() == 2 and db.query(FarmerMemory).count() == 0


def test_admins_see_the_memory_days_and_recent_messages(client, claude, farmer, db_session, super_admin, invite):  # noqa: F811
    headers_, _ = farmer
    client.post(ASK, headers=headers_, json={"message": "When to give urea to paddy?"})
    with db_session() as db:
        job.run(db, _fake_summary())
        fid = db.query(ChatThread).one().farmer_id
    root = super_admin.login()
    admin = invite(root, "daily@annadata.test").login()
    for who in (root, admin):
        out = client.get(f"{API}/admin/farmers/{fid}/conversation", headers=headers(who)).json()
        assert "Tenali" in out["memory"] and out["days"][0]["questions"] == 1
        assert out["recent"][0]["role"] == "assistant" and out["diagnosis_photos"] == []
    assert client.get(f"{API}/admin/farmers/{fid}/conversation", headers=headers_).status_code == 401
