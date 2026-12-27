from app.auth import cookie


async def test_join_without_creating_a_home(clients):
    owner, guest, other = [await clients() for _ in range(3)]
    home = (await owner.post("families", json={"name": "Garden House"})).json()
    await owner.post(f"families/{home['id']}/invitations", json={"recipient": guest.uid})
    assert (await guest.get("families")).json() == []
    assert (await other.get("invitations")).json() == []
    invite, = (await guest.get("invitations")).json()
    assert invite["family_name"] == home["name"]
    assert (await guest.post(f"invitations/{invite['id']}/accept")).is_success
    assert (await guest.get("families")).json() == [home]
    assert (await guest.get("invitations")).json() == []


async def test_family(group):
    a, b, c, fid = group
    path = "families/" + fid + "/members"
    assert len((await b.get(path)).json()) == 2
    assert (await c.get(path)).status_code == 404
    assert (await b.delete(path + "/" + a.uid)).status_code == 403
    assert (await a.patch(path + "/" + b.uid, json={"role": "owner"})).is_success
    assert (await b.delete(path + "/" + a.uid)).is_success
    assert (await a.get(path)).status_code == 404
    raw = b.cookies[cookie]
    assert (await b.post("auth/logout")).is_success
    b.cookies.set(cookie, raw)
    assert (await b.get("auth/me")).status_code == 401


async def test_closed_invitations(group):
    a, b, c, fid = group
    path = f"families/{fid}/invitations"
    assert (await b.post(path, json={"recipient": c.uid})).status_code == 403
    for action, actor in [("reject", c), ("revoke", a)]:
        invite = await a.post(path, json={"recipient": c.uid})
        url = "invitations/" + invite.json()["id"]
        assert (await actor.post(url + "/" + action)).is_success
        assert (await c.post(url + "/accept")).status_code == 409
