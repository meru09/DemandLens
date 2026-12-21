from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from backend.database import Base, get_db
from backend.main import app


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _register(client: TestClient, email: str, business_name: str):
    resp = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "business_name": business_name,
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_create_multiple_workspaces_and_isolate_datasets(client, monkeypatch, tmp_path):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "owner@example.com", "Primary Shop")
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    first_biz_id = owner["business"]["id"]

    # Create a second workspace
    create_resp = client.post(
        "/businesses",
        headers=headers,
        json={"business_name": "Secondary Warehouse"},
    )
    assert create_resp.status_code == 201
    second_biz = create_resp.json()
    assert second_biz["business_name"] == "Secondary Warehouse"
    assert second_biz["role"] == "owner"
    second_biz_id = second_biz["business_id"]
    assert second_biz_id != first_biz_id

    # Duplicate workspace name for the same user is rejected
    dup_resp = client.post(
        "/businesses",
        headers=headers,
        json={"business_name": "secondary warehouse"},
    )
    assert dup_resp.status_code == 409

    # GET /businesses returns both workspaces
    list_resp = client.get("/businesses", headers=headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 2

    # Upload dataset to workspace 1; workspace 2 must remain empty
    csv_bytes = b"InvoiceDate,StockCode,Quantity\n2025-01-06,SKU1,10\n"
    up_resp = client.post(
        f"/businesses/{first_biz_id}/datasets/upload",
        headers=headers,
        files={"file": ("w1.csv", csv_bytes, "text/csv")},
    )
    assert up_resp.status_code == 201

    ds_w1 = client.get(f"/businesses/{first_biz_id}/datasets", headers=headers).json()
    ds_w2 = client.get(f"/businesses/{second_biz_id}/datasets", headers=headers).json()
    assert len(ds_w1) == 1
    assert ds_w2 == []


def test_business_member_management_and_role_permissions(client, monkeypatch, tmp_path):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "owner@example.com", "Alpha Co")
    member_user = _register(client, "member@example.com", "Member Own Co")
    outsider = _register(client, "outsider@example.com", "Outsider Co")

    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    member_headers = {"Authorization": f"Bearer {member_user['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}

    biz_id = owner["business"]["id"]
    owner_id = owner["user"]["id"]
    member_id = member_user["user"]["id"]

    # Owner adds member@example.com
    add_resp = client.post(
        f"/businesses/{biz_id}/members",
        headers=owner_headers,
        json={"email": "MEMBER@example.com", "role": "member"},
    )
    assert add_resp.status_code == 201
    assert add_resp.json()["user_id"] == member_id
    assert add_resp.json()["role"] == "member"

    # Duplicate membership rejected
    dup_add = client.post(
        f"/businesses/{biz_id}/members",
        headers=owner_headers,
        json={"email": "member@example.com", "role": "member"},
    )
    assert dup_add.status_code == 409

    # Unknown user rejected
    missing_add = client.post(
        f"/businesses/{biz_id}/members",
        headers=owner_headers,
        json={"email": "nobody@example.com", "role": "member"},
    )
    assert missing_add.status_code == 404

    # Owner can list members
    members_resp = client.get(f"/businesses/{biz_id}/members", headers=owner_headers)
    assert members_resp.status_code == 200
    assert len(members_resp.json()) == 2

    # Member can see Alpha Co in GET /businesses and upload/view datasets,
    # but cannot manage members or delete datasets
    member_businesses = client.get("/businesses", headers=member_headers).json()
    assert any(b["business_id"] == biz_id and b["role"] == "member" for b in member_businesses)

    csv_bytes = b"InvoiceDate,StockCode,Quantity\n2025-01-06,SKU1,10\n"
    up_resp = client.post(
        f"/businesses/{biz_id}/datasets/upload",
        headers=owner_headers,
        files={"file": ("alpha.csv", csv_bytes, "text/csv")},
    )
    assert up_resp.status_code == 201
    dataset_id = up_resp.json()["dataset_id"]

    assert client.get(f"/businesses/{biz_id}/datasets", headers=member_headers).status_code == 200
    assert client.get(f"/businesses/{biz_id}/members", headers=member_headers).status_code == 403
    assert (
        client.post(
            f"/businesses/{biz_id}/members",
            headers=member_headers,
            json={"email": "outsider@example.com", "role": "member"},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/businesses/{biz_id}/datasets/{dataset_id}",
            headers=member_headers,
        ).status_code
        == 403
    )

    # Outsider receives 404 (tenant isolation)
    assert client.get(f"/businesses/{biz_id}/members", headers=outsider_headers).status_code == 404
    assert client.get(f"/businesses/{biz_id}/datasets", headers=outsider_headers).status_code == 404

    # Owner cannot remove self
    assert (
        client.delete(
            f"/businesses/{biz_id}/members/{owner_id}",
            headers=owner_headers,
        ).status_code
        == 400
    )

    # Owner removes member
    rem_resp = client.delete(
        f"/businesses/{biz_id}/members/{member_id}",
        headers=owner_headers,
    )
    assert rem_resp.status_code == 200
    assert rem_resp.json()["removed"] is True

    # Removed member loses access
    assert client.get(f"/businesses/{biz_id}/datasets", headers=member_headers).status_code == 404


def test_invited_member_login_workspace_switching_and_isolation(
    client, monkeypatch, tmp_path
):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "owner2@example.com", "Owner Workspace")
    member = _register(client, "invited@example.com", "Member Own Workspace")
    outsider = _register(client, "stranger@example.com", "Stranger Workspace")

    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}
    owner_biz_id = owner["business"]["id"]

    # Owner uploads, maps, and processes a dataset in Owner Workspace
    csv_rows = ["InvoiceDate,StockCode,Quantity"] + [
        f"2025-01-{6 + i * 7:02d},SKU_SHARED,{10 + i}"
        if 6 + i * 7 <= 31
        else f"2025-02-{6 + i * 7 - 31:02d},SKU_SHARED,{10 + i}"
        for i in range(6)
    ]
    up = client.post(
        f"/businesses/{owner_biz_id}/datasets/upload",
        headers=owner_headers,
        files={"file": ("shared.csv", "\n".join(csv_rows).encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 201
    ds_id = up.json()["dataset_id"]

    assert (
        client.put(
            f"/businesses/{owner_biz_id}/datasets/{ds_id}/mapping",
            headers=owner_headers,
            json={
                "date_column": "InvoiceDate",
                "product_column": "StockCode",
                "quantity_column": "Quantity",
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/businesses/{owner_biz_id}/datasets/{ds_id}/process",
            headers=owner_headers,
        ).status_code
        == 200
    )

    # Owner invites existing registered user
    add_resp = client.post(
        f"/businesses/{owner_biz_id}/members",
        headers=owner_headers,
        json={"email": "invited@example.com", "role": "member"},
    )
    assert add_resp.status_code == 201

    # Invited member logs in with their own credentials (simulating logout + login)
    login_resp = client.post(
        "/auth/login",
        json={"email": "invited@example.com", "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200
    member_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Member sees both their own workspace (owner) and the shared workspace (member), no duplicates
    member_businesses = client.get("/businesses", headers=member_headers).json()
    assert len(member_businesses) == 2
    roles_by_id = {b["business_id"]: b["role"] for b in member_businesses}
    assert roles_by_id[member["business"]["id"]] == "owner"
    assert roles_by_id[owner_biz_id] == "member"

    # Unrelated outsider does NOT see owner's workspace
    outsider_businesses = client.get("/businesses", headers=outsider_headers).json()
    assert all(b["business_id"] != owner_biz_id for b in outsider_businesses)

    # Member can switch to shared workspace and access datasets, products, forecasts, evaluation
    assert client.get(f"/businesses/{owner_biz_id}", headers=member_headers).status_code == 200
    ds_list = client.get(f"/businesses/{owner_biz_id}/datasets", headers=member_headers)
    assert ds_list.status_code == 200
    assert len(ds_list.json()) == 1

    prods = client.get(
        f"/businesses/{owner_biz_id}/datasets/{ds_id}/products",
        headers=member_headers,
    )
    assert prods.status_code == 200
    assert "SKU_SHARED" in prods.json()["products"]

    fc = client.get(
        f"/businesses/{owner_biz_id}/datasets/{ds_id}/products/SKU_SHARED/forecasts?horizon=3",
        headers=member_headers,
    )
    assert fc.status_code == 200
    assert len(fc.json()["forecasts"]) == 3

    # Member cannot perform owner-only actions
    assert client.get(f"/businesses/{owner_biz_id}/members", headers=member_headers).status_code == 403
    assert client.delete(f"/businesses/{owner_biz_id}/datasets/{ds_id}", headers=member_headers).status_code == 403

    # Re-login again preserves membership
    relogin = client.post(
        "/auth/login",
        json={"email": "invited@example.com", "password": "StrongPassword123!"},
    )
    assert relogin.status_code == 200
    relogin_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
    assert any(
        b["business_id"] == owner_biz_id and b["role"] == "member"
        for b in client.get("/businesses", headers=relogin_headers).json()
    )


def test_owner_can_delete_workspace_and_cleanup_all_data(
    client, monkeypatch, tmp_path
):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "delowner@example.com", "Disposable Co")
    member = _register(client, "delmember@example.com", "Member Keep Co")
    outsider = _register(client, "deloutsider@example.com", "Outsider Keep Co")

    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    member_headers = {"Authorization": f"Bearer {member['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}

    biz_id = owner["business"]["id"]

    # Create a second workspace for owner that must remain intact
    keep_biz = client.post(
        "/businesses",
        headers=owner_headers,
        json={"business_name": "Keep Me Co"},
    )
    assert keep_biz.status_code == 201
    keep_biz_id = keep_biz.json()["business_id"]

    # Upload, map, and process dataset in Disposable Co
    csv_rows = ["InvoiceDate,StockCode,Quantity"] + [
        f"2025-01-{6 + i * 7:02d},SKU_DEL,{10 + i}"
        if 6 + i * 7 <= 31
        else f"2025-02-{6 + i * 7 - 31:02d},SKU_DEL,{10 + i}"
        for i in range(6)
    ]
    up = client.post(
        f"/businesses/{biz_id}/datasets/upload",
        headers=owner_headers,
        files={"file": ("del.csv", "\n".join(csv_rows).encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 201
    ds_id = up.json()["dataset_id"]

    assert (
        client.put(
            f"/businesses/{biz_id}/datasets/{ds_id}/mapping",
            headers=owner_headers,
            json={
                "date_column": "InvoiceDate",
                "product_column": "StockCode",
                "quantity_column": "Quantity",
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/businesses/{biz_id}/datasets/{ds_id}/process",
            headers=owner_headers,
        ).status_code
        == 200
    )

    # Add member
    assert (
        client.post(
            f"/businesses/{biz_id}/members",
            headers=owner_headers,
            json={"email": "delmember@example.com", "role": "member"},
        ).status_code
        == 201
    )

    upload_dir = tmp_path / "uploads" / f"business_{biz_id}"
    processed_dir = tmp_path / "data" / "processed" / f"business_{biz_id}"
    assert upload_dir.is_dir() and any(upload_dir.iterdir())
    assert processed_dir.is_dir() and any(processed_dir.iterdir())

    # Unauthenticated -> 401; Outsider -> 404; Member -> 403
    assert client.delete(f"/businesses/{biz_id}").status_code == 401
    assert client.delete(f"/businesses/{biz_id}", headers=outsider_headers).status_code == 404
    assert client.delete(f"/businesses/{biz_id}", headers=member_headers).status_code == 403

    # Owner deletes workspace
    del_resp = client.delete(f"/businesses/{biz_id}", headers=owner_headers)
    assert del_resp.status_code == 200
    assert del_resp.json() == {"business_id": biz_id, "deleted": True}

    # Files & directories cleaned up
    assert not upload_dir.exists()
    assert not processed_dir.exists()

    # Already-deleted workspace returns 404 safely
    assert client.delete(f"/businesses/{biz_id}", headers=owner_headers).status_code == 404
    assert client.get(f"/businesses/{biz_id}/datasets", headers=owner_headers).status_code == 404

    # Owner's second workspace remains intact; member no longer sees deleted workspace
    owner_businesses = client.get("/businesses", headers=owner_headers).json()
    assert [b["business_id"] for b in owner_businesses] == [keep_biz_id]
    member_businesses = client.get("/businesses", headers=member_headers).json()
    assert all(b["business_id"] != biz_id for b in member_businesses)


def test_owner_can_rename_workspace_and_member_cannot(client):
    owner = _register(client, "renowner@example.com", "Original Name")
    member = _register(client, "renmember@example.com", "Member Own")
    outsider = _register(client, "renoutsider@example.com", "Outsider Own")

    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    member_headers = {"Authorization": f"Bearer {member['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}
    biz_id = owner["business"]["id"]

    # Second workspace for duplicate-name check
    assert (
        client.post(
            "/businesses",
            headers=owner_headers,
            json={"business_name": "Existing Second"},
        ).status_code
        == 201
    )

    assert (
        client.post(
            f"/businesses/{biz_id}/members",
            headers=owner_headers,
            json={"email": "renmember@example.com", "role": "member"},
        ).status_code
        == 201
    )

    # Member & outsider cannot rename
    assert (
        client.patch(
            f"/businesses/{biz_id}",
            headers=member_headers,
            json={"business_name": "Hacked Name"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/businesses/{biz_id}",
            headers=outsider_headers,
            json={"business_name": "Hacked Name"},
        ).status_code
        == 404
    )

    # Duplicate name for same owner rejected
    assert (
        client.patch(
            f"/businesses/{biz_id}",
            headers=owner_headers,
            json={"business_name": "existing second"},
        ).status_code
        == 409
    )

    # Owner renames successfully
    ren = client.patch(
        f"/businesses/{biz_id}",
        headers=owner_headers,
        json={"business_name": "Renamed Store"},
    )
    assert ren.status_code == 200
    assert ren.json()["business_name"] == "Renamed Store"

    detail = client.get(f"/businesses/{biz_id}", headers=owner_headers)
    assert detail.status_code == 200
    detail_data = detail.json()
    assert detail_data["business_name"] == "Renamed Store"
    assert detail_data["member_count"] == 2
    assert detail_data["dataset_count"] == 0
    assert detail_data["max_upload_size_bytes"] > 0
    assert ".csv" in detail_data["allowed_extensions"]


def test_change_password_verifies_current_password_and_updates_login(client):
    _register(client, "pwuser@example.com", "PW Store")
    login1 = client.post(
        "/auth/login",
        json={"email": "pwuser@example.com", "password": "StrongPassword123!"},
    )
    assert login1.status_code == 200
    headers = {"Authorization": f"Bearer {login1.json()['access_token']}"}

    # Unauthenticated -> 401
    assert (
        client.post(
            "/auth/change-password",
            json={
                "current_password": "StrongPassword123!",
                "new_password": "NewPassword456!",
                "confirm_password": "NewPassword456!",
            },
        ).status_code
        == 401
    )

    # Wrong current password -> 400
    assert (
        client.post(
            "/auth/change-password",
            headers=headers,
            json={
                "current_password": "WrongPassword!",
                "new_password": "NewPassword456!",
                "confirm_password": "NewPassword456!",
            },
        ).status_code
        == 400
    )

    # Mismatched confirmation -> 422
    assert (
        client.post(
            "/auth/change-password",
            headers=headers,
            json={
                "current_password": "StrongPassword123!",
                "new_password": "NewPassword456!",
                "confirm_password": "DifferentPassword789!",
            },
        ).status_code
        == 422
    )

    # Valid password change -> 200
    ok = client.post(
        "/auth/change-password",
        headers=headers,
        json={
            "current_password": "StrongPassword123!",
            "new_password": "NewPassword456!",
            "confirm_password": "NewPassword456!",
        },
    )
    assert ok.status_code == 200
    assert "NewPassword456!" not in ok.text
    assert "password_hash" not in ok.text

    # Old password fails, new password succeeds
    assert (
        client.post(
            "/auth/login",
            json={"email": "pwuser@example.com", "password": "StrongPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login",
            json={"email": "pwuser@example.com", "password": "NewPassword456!"},
        ).status_code
        == 200
    )


def test_member_signup_pending_approval_and_rejection_flow(client, monkeypatch, tmp_path):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "ownergate@example.com", "North Coast Supply")
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    biz_id = owner["business"]["id"]

    # Nonexistent business returns 404
    missing = client.post(
        "/auth/register",
        json={
            "email": "lost@example.com",
            "password": "StrongPassword123!",
            "business_name": "Does Not Exist",
            "role": "MEMBER",
        },
    )
    assert missing.status_code == 404

    # Member signup against existing business creates PENDING membership
    pending_reg = client.post(
        "/auth/register",
        json={
            "email": "joiner1@example.com",
            "password": "StrongPassword123!",
            "business_name": "north coast supply",
            "role": "MEMBER",
        },
    )
    assert pending_reg.status_code == 201
    assert pending_reg.json()["membership_status"] == "PENDING"
    joiner1_id = pending_reg.json()["user"]["id"]
    joiner1_headers = {"Authorization": f"Bearer {pending_reg.json()['access_token']}"}

    # Pending member sees PENDING in GET /businesses but cannot access protected business data
    my_biz = client.get("/businesses", headers=joiner1_headers).json()
    assert len(my_biz) == 1
    assert my_biz[0]["business_id"] == biz_id
    assert my_biz[0]["status"] == "PENDING"
    assert client.get(f"/businesses/{biz_id}", headers=joiner1_headers).status_code == 404
    assert client.get(f"/businesses/{biz_id}/datasets", headers=joiner1_headers).status_code == 404

    # Pending member cannot approve themselves
    assert (
        client.post(
            f"/businesses/{biz_id}/members/{joiner1_id}/approve",
            headers=joiner1_headers,
        ).status_code
        == 404
    )

    # Owner views members and approves joiner1
    roster = client.get(f"/businesses/{biz_id}/members", headers=owner_headers).json()
    assert any(m["user_id"] == joiner1_id and m["status"] == "PENDING" for m in roster)

    approve = client.post(
        f"/businesses/{biz_id}/members/{joiner1_id}/approve",
        headers=owner_headers,
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "APPROVED"

    # Approved member can now access protected workspace data
    assert client.get(f"/businesses/{biz_id}", headers=joiner1_headers).status_code == 200
    assert client.get(f"/businesses/{biz_id}/datasets", headers=joiner1_headers).status_code == 200

    # Second joiner gets rejected -> membership removed
    pending_reg2 = client.post(
        "/auth/register",
        json={
            "email": "joiner2@example.com",
            "password": "StrongPassword123!",
            "business_name": "North Coast Supply",
            "role": "MEMBER",
        },
    )
    assert pending_reg2.status_code == 201
    joiner2_id = pending_reg2.json()["user"]["id"]
    joiner2_headers = {"Authorization": f"Bearer {pending_reg2.json()['access_token']}"}

    reject = client.post(
        f"/businesses/{biz_id}/members/{joiner2_id}/reject",
        headers=owner_headers,
    )
    assert reject.status_code == 200
    assert reject.json()["removed"] is True
    assert client.get("/businesses", headers=joiner2_headers).json() == []


def test_removed_member_join_request_flow(client):
    owner = _register(client, "owner_jr@example.com", "Harborline Supply")
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    biz_id = owner["business"]["id"]

    # Register a second user (with their own workspace), add as member, then remove them
    member = _register(client, "member_jr@example.com", "Temp Workspace")
    member_id = member["user"]["id"]
    member_biz_id = member["business"]["id"]
    member_headers = {"Authorization": f"Bearer {member['access_token']}"}

    # Member deletes their own Temp Workspace so they have 0 memberships after removal
    del_own = client.delete(f"/businesses/{member_biz_id}", headers=member_headers)
    assert del_own.status_code == 200

    # Owner adds member, then removes them
    add_resp = client.post(
        f"/businesses/{biz_id}/members",
        headers=owner_headers,
        json={"email": "member_jr@example.com", "role": "member"},
    )
    assert add_resp.status_code == 201

    rem_resp = client.delete(
        f"/businesses/{biz_id}/members/{member_id}",
        headers=owner_headers,
    )
    assert rem_resp.status_code == 200
    assert client.get("/businesses", headers=member_headers).json() == []

    # User with 0 approved memberships cannot access protected business data
    assert client.get(f"/businesses/{biz_id}", headers=member_headers).status_code == 404
    assert client.get(f"/businesses/{biz_id}/datasets", headers=member_headers).status_code == 404

    # Nonexistent business returns 404
    missing_resp = client.post(
        "/businesses/join-request",
        headers=member_headers,
        json={"business_name": "Does Not Exist Co"},
    )
    assert missing_resp.status_code == 404

    # Removed member requests to join existing business (case-insensitive) -> PENDING
    join_resp = client.post(
        "/businesses/join-request",
        headers=member_headers,
        json={"business_name": "harborline supply"},
    )
    assert join_resp.status_code == 201
    join_data = join_resp.json()
    assert join_data["business_id"] == biz_id
    assert join_data["role"] == "member"
    assert join_data["status"] == "PENDING"

    # Still cannot access protected data while PENDING
    assert client.get(f"/businesses/{biz_id}", headers=member_headers).status_code == 404
    assert client.get(f"/businesses/{biz_id}/datasets", headers=member_headers).status_code == 404

    # Duplicate pending request returns 409
    dup_pending = client.post(
        "/businesses/join-request",
        headers=member_headers,
        json={"business_name": "Harborline Supply"},
    )
    assert dup_pending.status_code == 409

    # Owner approves -> duplicate request while APPROVED also returns 409
    approve_resp = client.post(
        f"/businesses/{biz_id}/members/{member_id}/approve",
        headers=owner_headers,
    )
    assert approve_resp.status_code == 200

    dup_approved = client.post(
        "/businesses/join-request",
        headers=member_headers,
        json={"business_name": "Harborline Supply"},
    )
    assert dup_approved.status_code == 409
