from uuid import UUID

from sqlalchemy import select
from test_device import binary, register

from app.core import sessions
from app.models import Answer, Revision


async def test_hybrid_modes_and_family_boundary(group):
    a, b, outside, fid = group
    for user in (a, b, outside):
        await register(user)
    base = f"families/{fid}/"
    draft = {"protocol": "family-v1", "day": "2027-01-04"}
    for section, kind, data in [
        ("activities", "daily_question", {"prompt": "Who's bringing the mangoes?"}),
        ("events", "birthday", {"title": "Aaji's birthday"}),
        ("roots", "recipe", {"data": {"title": "Kanda poha"}}),
        ("roots", "tradition", {"data": {"title": "Sunday chai"}}),
    ]:
        body = dict(draft, kind=kind, shared=data)
        result = await a.post(base + section, json=body)
        assert result.status_code == 201, result.text
        eid = result.json()["id"]
        url = f"{section}/{eid}"
        assert (await b.get(url)).json()["shared"] == data
        assert (await outside.get(url)).status_code == 404
        async with sessions() as db:
            row = await db.get(Revision, (UUID(eid), 1))
            assert row.ciphertext.startswith("family.v1:")
            assert (
                data.get("prompt", data.get("title", data.get("data", {}).get("title")))
                not in row.ciphertext
            )
        if section == "events":
            for attending in (True, False):
                assert (
                    await b.post(
                        url + "/responses",
                        json={"protocol": "family-v1", "shared": {"attending": attending}},
                    )
                ).is_success
            replies = (await a.get(url + "/responses")).json()
            assert len(replies) == 1 and not replies[0]["shared"]["attending"]
    for section, kind in [("memories", "everyday"), ("roots", "person"), ("roots", "story")]:
        payload = dict(draft, kind=kind, shared={"data": {"title": "Private"}})
        assert (await a.post(base + section, json=payload)).status_code == 422
    bad = dict(draft, kind="daily_question", shared={"prompt": "OK", "voiceUrl": "private"})
    assert (await a.post(base + "activities", json=bad)).status_code == 422


async def test_recovery_is_author_scoped_atomic_and_preserves_originals(group):
    a, b, outsider, fid = group
    for user in (a, b, outsider):
        await register(user)
    url = f"families/{fid}/activities"
    before, answer = binary(), binary()
    draft = {
        "kind": "daily_question",
        "day": "2026-12-03",
        "protocol": "mls10",
        "ciphertext": before,
    }
    eid = (await a.post(url, json=draft)).json()["id"]
    path = f"activities/{eid}/responses"
    aid = (await b.post(path, json={"protocol": "mls10", "ciphertext": answer})).json()
    review = url + "/recover"
    item = {"entry_id": eid, "version": 1, "shared": {"prompt": "Which village?"}}
    reply = dict(item, answer_id=aid, shared={"text": "Wai"})
    assert (await outsider.post(review, json=[item])).status_code == 404
    assert (await b.post(review, json=[item])).status_code == 403
    assert (await a.post(review, json=[item, reply])).status_code == 403
    assert (await a.get(url)).json()[0]["protocol"] == "mls10"
    assert (await a.post(review, json=[dict(item, version=2)])).status_code == 409
    assert (await a.post(review, json=[item])).json() == 1
    assert (await a.post(review, json=[item])).json() == 0
    assert (await b.post(review, json=[reply])).json() == 1
    current = (await b.get(url)).json()[0]
    assert current["shared"] == item["shared"] and current["ciphertext"] == before
    assert current["version"] == 1 and current["id"] == eid and current["has_responses"]
    replies = (await a.get(url + "/responses", params={"entry_ids": eid})).json()
    assert replies[0]["shared"] == reply["shared"] and replies[0]["ciphertext"] == answer
    async with sessions() as db:
        raw = await db.scalar(select(Answer.ciphertext).where(Answer.id == UUID(aid)))
        assert raw.endswith(":" + answer)
