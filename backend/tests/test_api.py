import uuid
import pytest
from fastapi.testclient import TestClient
from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, password: str = "GarageOS@2026"):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_unauthenticated_blocked(client: TestClient):
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/branches").status_code == 401
    assert client.get("/api/jobs").status_code == 401
    assert client.get("/api/state").status_code == 401
    assert client.get("/api/audit-logs").status_code == 401


def test_super_admin_and_state_roundtrip(client: TestClient):
    bad = _login(client, "superadmin@garageos.in", "wrong-pass")
    assert bad.status_code == 401

    res = _login(client, "superadmin@garageos.in")
    assert res.status_code == 200
    token = res.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    branches = client.get("/api/branches", headers=headers).json()
    names = [b["name"] for b in branches]
    assert "Chennai Central" in names
    assert "Coimbatore West" in names
    assert "Madurai South" in names

    sample = {"jobs": [{"id": "RO-9002", "status": "Checked In"}], "version": 2}
    assert client.put("/api/state", json={"payload": sample}, headers=headers).status_code == 200
    assert client.get("/api/state", headers=headers).json()["payload"]["jobs"][0]["id"] == "RO-9002"


def test_branch_isolation_and_rbac(client: TestClient):
    chennai_admin = _login(client, "admin.chennai@garageos.in").json()
    headers = {"Authorization": f"Bearer {chennai_admin['accessToken']}"}

    # Branch Admin only sees BR-01
    branches = client.get("/api/branches", headers=headers).json()
    assert [b["id"] for b in branches] == ["BR-01"]

    # Cross-branch query by tampering with branch_id must return 403
    assert client.get("/api/customers?branch_id=BR-02", headers=headers).status_code == 403
    assert client.get("/api/jobs?branch_id=BR-02", headers=headers).status_code == 403

    # Branch Admin cannot create a new branch (Super Admin only)
    assert (
        client.post(
            "/api/branches",
            json={"name": "Salem North", "city": "Salem", "phone": "0427", "manager": "Test"},
            headers=headers,
        ).status_code
        == 403
    )

    # Technician cannot access user management or audit logs
    tech_token = _login(client, "tech.chennai@garageos.in").json()["accessToken"]
    tech_headers = {"Authorization": f"Bearer {tech_token}"}
    assert client.get("/api/users", headers=tech_headers).status_code == 403
    assert client.get("/api/audit-logs", headers=tech_headers).status_code == 403


def test_registration_deactivation_and_audit_log(client: TestClient):
    unique_email = f"cust.{uuid.uuid4().hex[:6]}@example.in"
    reg = client.post(
        "/api/auth/register",
        json={"email": unique_email, "full_name": "Test Driver", "password": "Driver@2026", "branch_id": "BR-01"},
    )
    assert reg.status_code == 201
    new_user_id = reg.json()["user"]["id"]
    assert reg.json()["user"]["roleKey"] == "customer"

    # Super Admin deactivates the new user
    sa_token = _login(client, "superadmin@garageos.in").json()["accessToken"]
    sa_headers = {"Authorization": f"Bearer {sa_token}"}
    deact = client.patch(f"/api/users/{new_user_id}/status", json={"is_active": False}, headers=sa_headers)
    assert deact.status_code == 200
    assert deact.json()["isActive"] is False

    # Deactivated user cannot log in
    assert _login(client, unique_email, "Driver@2026").status_code == 403

    # Audit log recorded the status change
    logs = client.get("/api/audit-logs", headers=sa_headers).json()
    assert any(l["action"] == "users.status_change" and l["entityId"] == new_user_id for l in logs)


def test_customer_vehicle_passport_and_duplicate_prevention(client: TestClient):
    adv = _login(client, "advisor.chennai@garageos.in").json()
    headers = {"Authorization": f"Bearer {adv['accessToken']}"}

    # Create a new customer in BR-01
    phone = f"+91 98400 {uuid.uuid4().hex[:5]}"
    c_res = client.post(
        "/api/customers",
        json={"branch_id": "BR-01", "name": "Vikramaditya R", "phone": phone, "email": "vikram.r@example.in"},
        headers=headers,
    )
    assert c_res.status_code == 201
    cust_id = c_res.json()["id"]

    # Duplicate phone rejected
    assert (
        client.post(
            "/api/customers",
            json={"branch_id": "BR-01", "name": "Duplicate", "phone": phone},
            headers=headers,
        ).status_code
        == 409
    )

    # Create vehicle with normalized reg_no
    reg_suffix = uuid.uuid4().hex[:4].upper()
    reg_no = f"TN 09 ZZ {reg_suffix}"
    v_res = client.post(
        "/api/vehicles",
        json={"customer_id": cust_id, "reg_no": f"  tn  09  zz  {reg_suffix} ", "make": "Skoda", "model": "Kushaq", "fuel": "Petrol", "year": 2024},
        headers=headers,
    )
    assert v_res.status_code == 201
    veh_id = v_res.json()["id"]
    assert v_res.json()["regNo"] == reg_no

    # Duplicate registration rejected
    assert (
        client.post(
            "/api/vehicles",
            json={"customer_id": cust_id, "reg_no": reg_no, "make": "Skoda", "model": "Kushaq"},
            headers=headers,
        ).status_code
        == 409
    )

    # Attach document and fetch Vehicle Digital Passport
    doc_res = client.post(
        f"/api/vehicles/{veh_id}/documents",
        json={"doc_type": "RC", "title": "Registration Certificate", "file_url": "/docs/rc-sample.pdf"},
        headers=headers,
    )
    assert doc_res.status_code == 201

    passport = client.get(f"/api/vehicles/{veh_id}/passport", headers=headers)
    assert passport.status_code == 200
    p_data = passport.json()
    assert p_data["vehicle"]["regNo"] == reg_no
    assert p_data["owner"]["id"] == cust_id
    assert len(p_data["documents"]) == 1

    # Search finds the new vehicle
    found = client.get(f"/api/vehicles/search?q={reg_suffix}", headers=headers).json()
    assert any(v["id"] == veh_id for v in found)

    # Coimbatore admin (BR-02) cannot view BR-01 vehicle passport
    cbe_token = _login(client, "admin.coimbatore@garageos.in").json()["accessToken"]
    assert client.get(f"/api/vehicles/{veh_id}/passport", headers={"Authorization": f"Bearer {cbe_token}"}).status_code == 403


def test_workshop_full_lifecycle_and_bays(client: TestClient):
    adv_token = _login(client, "advisor.chennai@garageos.in").json()["accessToken"]
    mgr_token = _login(client, "manager.chennai@garageos.in").json()["accessToken"]
    cust_token = _login(client, "rahul.menon@example.in").json()["accessToken"]
    adv_h = {"Authorization": f"Bearer {adv_token}"}
    mgr_h = {"Authorization": f"Bearer {mgr_token}"}
    cust_h = {"Authorization": f"Bearer {cust_token}"}

    # 1. Create Job Card
    j_res = client.post(
        "/api/workshop/jobs",
        json={
            "branch_id": "BR-01",
            "division": "repair",
            "service": "40,000 km Periodic Service",
            "customer": "Rahul Menon",
            "vehicle": "Hyundai Creta SX",
            "reg": "TN 09 CK 4821",
            "complaint": "Brake squeal on low speed",
        },
        headers=adv_h,
    )
    assert j_res.status_code == 201
    job_id = j_res.json()["id"]

    # 2. Record Intake Evidence
    in_res = client.post(
        f"/api/workshop/jobs/{job_id}/intake",
        json={"odometer_km": 34510, "fuel_level": "75%", "visible_damage": "Minor scuff on front bumper", "belongings": "Toolkit + Jack"},
        headers=adv_h,
    )
    assert in_res.status_code == 201
    assert in_res.json()["status"] == "Inspection"

    # 3. Create Estimate v1 (Labor 2000 + Parts 4000, GST 18% = 1080 -> 7080)
    est_res = client.post(
        f"/api/workshop/jobs/{job_id}/estimates",
        json={
            "items": [
                {"type": "labor", "name": "Periodic Inspection & Brake Cleaning", "amount": 2000},
                {"type": "part", "name": "Synthetic Oil & Brake Pads", "amount": 4000},
            ]
        },
        headers=adv_h,
    )
    assert est_res.status_code == 201
    assert est_res.json()["version"] == 1
    assert est_res.json()["grandTotal"] == 7080

    # 4. Customer approves Estimate v1
    dec_res = client.post(
        f"/api/workshop/jobs/{job_id}/estimates/1/decision",
        json={"decision": "Approved", "note": "Proceed with OEM pads"},
        headers=cust_h,
    )
    assert dec_res.status_code == 200
    assert client.post(f"/api/workshop/jobs/{job_id}/estimates/1/decision",
                       json={"decision":"Rejected"}, headers=cust_h).status_code == 409
    assert dec_res.json()["jobStatus"] == "Approved"

    # 5. Workshop Manager assigns Technician & Service Bay
    asg_res = client.post(
        f"/api/workshop/jobs/{job_id}/assign",
        json={"tech_name": "Siva Kumar", "bay_id": "BAY-01"},
        headers=mgr_h,
    )
    assert asg_res.status_code == 200
    assert asg_res.json()["status"] == "In Progress"

    # 6. QC Pass releases Bay and marks Ready for Delivery
    qc_res = client.post(
        f"/api/workshop/jobs/{job_id}/qc",
        json={"passed": True, "checklist": [{"item": "Brake test", "ok": True}], "notes": "Road test passed"},
        headers=mgr_h,
    )
    assert qc_res.status_code == 201
    assert qc_res.json()["status"] == "Ready for Delivery"

    # 7. Deliver
    deliv = client.patch(f"/api/workshop/jobs/{job_id}/status", json={"status": "Delivered"}, headers=adv_h)
    assert deliv.status_code == 200

    # 8. Detail endpoint returns full evidence trail
    detail = client.get(f"/api/workshop/jobs/{job_id}/detail", headers=adv_h).json()
    assert detail["job"]["status"] == "Delivered"
    assert len(detail["intakes"]) == 1
    assert len(detail["estimates"]) == 1
    assert detail["qc"][0]["passed"] is True


def test_inventory_atomic_allocation_procurement_and_transfer(client: TestClient):
    parts_token = _login(client, "parts.chennai@garageos.in").json()["accessToken"]
    sa_token = _login(client, "superadmin@garageos.in").json()["accessToken"]
    parts_h = {"Authorization": f"Bearer {parts_token}"}
    sa_h = {"Authorization": f"Bearer {sa_token}"}

    # Check initial stock of PT-102 (Creta Brake Pad Set = 4)
    parts_list = client.get("/api/inventory/parts", headers=parts_h).json()
    pad = next(p for p in parts_list if p["id"] == "PT-102")
    initial_stock = pad["stock"]

    # Requesting more than available must fail with 409 Conflict (no overselling)
    over = client.post("/api/inventory/parts/PT-102/allocate", json={"job_id": "RO-TEST", "qty": initial_stock + 50}, headers=parts_h)
    assert over.status_code == 409

    # Valid allocation decrements stock atomically
    ok_alloc = client.post("/api/inventory/parts/PT-102/allocate", json={"job_id": "RO-TEST", "qty": 1}, headers=parts_h)
    assert ok_alloc.status_code == 200
    assert ok_alloc.json()["remainingStock"] == initial_stock - 1

    # Procurement: Create PO -> Approve -> Receive goods
    po_res = client.post(
        "/api/inventory/purchase-orders",
        json={"branch_id": "BR-01", "supplier_id": "SUP-01", "part_id": "PT-102", "qty": 5},
        headers=parts_h,
    )
    assert po_res.status_code == 201
    po_id = po_res.json()["id"]

    assert client.post(f"/api/inventory/purchase-orders/{po_id}/approve", headers=parts_h).status_code == 200
    rcv = client.post(f"/api/inventory/purchase-orders/{po_id}/receive", headers=parts_h)
    assert rcv.status_code == 200
    assert rcv.json()["newStock"] == initial_stock - 1 + 5

    # Inter-branch transfer: PT-201 (Coimbatore) -> BR-01 (Chennai)
    trf = client.post(
        "/api/inventory/transfer",
        json={"source_part_id": "PT-201", "target_branch_id": "BR-01", "qty": 2},
        headers=sa_h,
    )
    assert trf.status_code == 200
    assert trf.json()["targetPartId"] == "PT-101"

    # Ledger has recorded movements
    movements = client.get("/api/inventory/movements", headers=parts_h).json()
    assert any(m["referenceId"] == po_id and m["type"] == "RECEIPT" for m in movements)


def test_billing_gst_split_payments_pricing_rbac_and_pnl(client: TestClient):
    bill_token = _login(client, "billing.chennai@garageos.in").json()["accessToken"]
    adm_token = _login(client, "admin.chennai@garageos.in").json()["accessToken"]
    bill_h = {"Authorization": f"Bearer {bill_token}"}
    adm_h = {"Authorization": f"Bearer {adm_token}"}

    # Billing staff cannot change master service rates (403)
    assert (
        client.post(
            "/api/finance/catalog",
            json={"division": "repair", "name": "Unauthorized Rate", "base_rate": 999},
            headers=bill_h,
        ).status_code
        == 403
    )

    # Branch Admin can add master service rate
    assert (
        client.post(
            "/api/finance/catalog",
            json={"division": "repair", "name": "AC Disinfection", "base_rate": 1500},
            headers=adm_h,
        ).status_code
        == 201
    )

    # Create GST Invoice: subtotal 8000 with 0% GST test or 6780 + 18% GST (~8000) -> let's use exact 18% on 5000 = 5900 (CGST 450 + SGST 450)
    inv = client.post(
        "/api/finance/invoices",
        json={
            "job_id": "RO-TEST-FIN",
            "branch_id": "BR-01",
            "customer": "Rahul Menon",
            "items": [{"name": "Periodic Service", "qty": 1, "rate": 5000}],
            "gst_rate": 0.18,
        },
        headers=bill_h,
    )
    assert inv.status_code == 201
    inv_data = inv.json()
    assert inv_data["cgst"] == 450
    assert inv_data["sgst"] == 450
    assert inv_data["grandTotal"] == 5900
    inv_id = inv_data["id"]

    # Split Payment: Cash 1900 + UPI 2000 + Card 2000 = 5900 -> Paid
    pay = client.post(
        f"/api/finance/invoices/{inv_id}/payments",
        json={
            "payments": [
                {"mode": "Cash", "amount": 1900},
                {"mode": "UPI", "amount": 2000, "reference_no": "UPI-8821"},
                {"mode": "Card", "amount": 2000, "reference_no": "POS-4410"},
            ]
        },
        headers=bill_h,
    )
    assert pay.status_code == 200
    assert pay.json()["status"] == "Paid"
    assert pay.json()["balance"] == 0
    credit = f"/api/finance/invoices/{inv_id}/credit-notes"
    assert client.post(credit, headers=bill_h, json={"amount":6000,"reason":"Over limit"}).status_code == 409

    # Record Expense & verify P&L
    exp = client.post(
        "/api/finance/expenses",
        json={"branch_id": "BR-01", "category": "Utilities", "description": "Workshop Power", "amount": 1200},
        headers=bill_h,
    )
    assert exp.status_code == 201

    pnl = client.get("/api/finance/pnl?branch_id=BR-01", headers=bill_h).json()
    assert pnl["collected"] >= 5900
    assert pnl["expenses"] >= 1200


def test_car_wash_slots_booking_queue_and_unified_passport(client: TestClient):
    adv_token = _login(client, "advisor.chennai@garageos.in").json()["accessToken"]
    adv_h = {"Authorization": f"Bearer {adv_token}"}

    svcs = client.get("/api/wash/services", headers=adv_h).json()
    assert len(svcs) >= 3

    slots = client.get("/api/wash/slots?branch_id=BR-01", headers=adv_h).json()
    assert len(slots) == 8
    assert slots[0]["capacity"] == 3

    # Book wash for seeded Hyundai Creta (VH-201 / TN 09 CK 4821)
    bk = client.post(
        "/api/wash/bookings",
        json={
            "branch_id": "BR-01",
            "service_id": "WS-01",
            "customer_name": "Rahul Menon",
            "vehicle_name": "Hyundai Creta SX",
            "vehicle_reg": "TN 09 CK 4821",
            "slot_time": "10:00",
        },
        headers=adv_h,
    )
    assert bk.status_code == 201
    bk_id = bk.json()["id"]
    job_id = bk.json()["jobCardId"]

    # Advance through Washing -> QC -> Delivered
    assert client.patch(f"/api/wash/bookings/{bk_id}/stage", json={"status": "Washing", "assigned_staff": "Arun"}, headers=adv_h).status_code == 200
    assert client.patch(f"/api/wash/bookings/{bk_id}/stage", json={"status": "Delivered"}, headers=adv_h).status_code == 200

    # Verify wash visit appears in VH-201's unified Vehicle Digital Passport
    passport = client.get("/api/vehicles/VH-201/passport", headers=adv_h).json()
    assert any(t["jobId"] == job_id and t["division"] == "wash" for t in passport["timeline"])


def test_workforce_attendance_leave_productivity_and_statutory_payroll(client: TestClient):
    adm_token = _login(client, "admin.chennai@garageos.in").json()["accessToken"]
    fin_token = _login(client, "finance.chennai@garageos.in").json()["accessToken"]
    adm_h = {"Authorization": f"Bearer {adm_token}"}
    fin_h = {"Authorization": f"Bearer {fin_token}"}

    # List branch employees (BR-01 only)
    emps = client.get("/api/workforce/employees", headers=adm_h).json()
    assert all(e["branchId"] == "BR-01" for e in emps)

    # Attendance check-in + approval
    att = client.post("/api/workforce/attendance", json={"employee_id": "EMP-01", "check_in": "08:55"}, headers=adm_h)
    assert att.status_code == 201
    att_id = att.json()["id"]
    assert client.patch(f"/api/workforce/attendance/{att_id}/approve", headers=adm_h).status_code == 200

    # Leave request + approval
    lv = client.post("/api/workforce/leaves", json={"employee_id": "EMP-01", "start_date": "2026-12-25", "end_date": "2026-12-25", "reason": "Family event"}, headers=adm_h)
    assert lv.status_code == 201
    assert client.patch(f"/api/workforce/leaves/{lv.json()['id']}/decide", json={"status": "Approved"}, headers=adm_h).status_code == 200

    # Productivity report
    prod = client.get("/api/workforce/productivity", headers=adm_h).json()
    assert any(p["name"] == "Siva Kumar" for p in prod)

    # Payroll EMP-01 (gross 19,000 <= 21,000 -> EPF 1800, ESI 143, PT 200)
    p1 = client.post("/api/workforce/payroll/run", json={"employee_id": "EMP-01", "pay_month": "2026-12", "overtime_pay": 500, "incentives": 1000}, headers=fin_h)
    assert p1.status_code == 201
    d1 = p1.json()
    assert d1["epfEmployee"] == 1800
    assert d1["esiEmployee"] == 143
    assert d1["professionalTax"] == 200
    assert d1["netPay"] == (19000 + 500 + 1000 - 1800 - 143 - 200)

    slip = client.get("/api/workforce/payroll/" + p1.json()["id"] + "/payslip",headers=fin_h)
    assert slip.status_code == 200 and "Net Pay" in slip.text
    # Payroll EMP-02 (gross 30,000, esi_eligible=False -> ESI 0, EPF capped at 15,000 = 1800)
    p2 = client.post("/api/workforce/payroll/run", json={"employee_id": "EMP-02", "pay_month": "2026-12"}, headers=fin_h)
    assert p2.status_code == 201
    assert p2.json()["esiEmployee"] == 0
    assert p2.json()["epfEmployee"] == 1800


def test_insurance_claim_lifecycle_and_supplier_scorecard(client: TestClient):
    adv_token = _login(client, "advisor.chennai@garageos.in").json()["accessToken"]
    bill_token = _login(client, "billing.chennai@garageos.in").json()["accessToken"]
    parts_token = _login(client, "parts.chennai@garageos.in").json()["accessToken"]
    adv_h = {"Authorization": f"Bearer {adv_token}"}
    bill_h = {"Authorization": f"Bearer {bill_token}"}
    parts_h = {"Authorization": f"Bearer {parts_token}"}

    # 1. Register accident claim
    c_res = client.post(
        "/api/insurance/claims",
        json={
            "branch_id": "BR-01",
            "vehicle_reg": "TN 09 CK 4821",
            "insurer_name": "HDFC ERGO",
            "policy_number": "POL-994120",
            "accident_summary": "Rear bumper & tail lamp impact",
            "estimated_amount": 32000,
        },
        headers=adv_h,
    )
    assert c_res.status_code == 201
    claim_id = c_res.json()["id"]

    # 2. Assign surveyor
    surv = client.patch(
        f"/api/insurance/claims/{claim_id}/surveyor",
        json={"surveyor_name": "K. Balasubramanian", "surveyor_phone": "+91 98400 77889"},
        headers=adv_h,
    )
    assert surv.status_code == 200
    assert surv.json()["status"] == "Surveyor Assigned"

    # 3. Insurer approval with deductible
    dec = client.patch(
        f"/api/insurance/claims/{claim_id}/decision",
        json={"approved": True, "approved_amount": 28500, "deductible_amount": 2000},
        headers=adv_h,
    )
    assert dec.status_code == 200
    assert dec.json()["approvedAmount"] == 28500

    # 4. Billing settles claim
    stl = client.post(f"/api/insurance/claims/{claim_id}/settle", json={"settled_amount": 28500}, headers=bill_h)
    assert stl.status_code == 200
    assert stl.json()["status"] == "Settled"
    assert client.post(f"/api/insurance/claims/{claim_id}/settle", json={"settled_amount":1}, headers=bill_h).status_code == 409

    # 5. Supplier performance scorecard & payment
    perf = client.get("/api/suppliers/performance", headers=parts_h).json()
    assert any(s["id"] == "SUP-01" for s in perf)
    spay = client.post(
        "/api/suppliers/SUP-01/payments",
        json={"branch_id": "BR-01", "amount": 5000, "mode": "NEFT", "reference_no": "UTR-20261219"},
        headers=bill_h,
    )
    assert spay.status_code == 201


def test_portal_journey_feedback_loyalty_and_consent_retention(client: TestClient):
    adv_token = _login(client, "advisor.chennai@garageos.in").json()["accessToken"]
    adv_h = {"Authorization": f"Bearer {adv_token}"}

    # 1. Submit complaint and verify it stays Open, then resolve
    fb = client.post(
        "/api/portal/feedback",
        json={"branch_id": "BR-01", "customer_id": "CU-101", "kind": "Complaint", "rating": 2, "comment": "Wash delay"},
        headers=adv_h,
    )
    assert fb.status_code == 201
    assert fb.json()["status"] == "Open"
    fb_id = fb.json()["id"]

    segs = client.get("/api/retention/segments", headers=adv_h).json()
    assert "CU-101" in segs["multiVehicleOwners"]
    assert "CU-101" in segs["unresolvedComplaints"]

    res = client.patch(f"/api/portal/feedback/{fb_id}/resolve", json={"resolution_note": "Issued complimentary foam wash"}, headers=adv_h)
    assert res.status_code == 200
    assert res.json()["status"] == "Resolved"

    # 2. Award loyalty points
    loy = client.post(
        "/api/portal/loyalty/award",
        json={"customer_id": "CU-101", "branch_id": "BR-01", "points_delta": 150, "reason": "Periodic service reward"},
        headers=adv_h,
    )
    assert loy.status_code == 201
    assert loy.json()["balance"] >= 150

    # 3. Consent-aware campaign creation
    opt_phone = f"+91 98409 {uuid.uuid4().hex[:5]}"
    client.post(
        "/api/customers",
        json={"branch_id": "BR-01", "name": "OptOut Guest", "phone": opt_phone, "comm_preferences": {"whatsapp": False, "sms": True}},
        headers=adv_h,
    )
    cmp_res = client.post(
        "/api/retention/campaigns",
        json={"branch_id": "BR-01", "name": "Monsoon Checkup", "segment": "All", "channel": "whatsapp", "message": "Book your brake inspection."},
        headers=adv_h,
    )
    assert cmp_res.status_code == 201
    assert cmp_res.json()["skippedNoConsent"] >= 1


def test_control_tower_and_constraint_aware_allocation(client: TestClient):
    sa_token = _login(client, "superadmin@garageos.in").json()["accessToken"]
    sa_h = {"Authorization": f"Bearer {sa_token}"}

    # 1. Consolidated Control Tower across all branches
    ct = client.get("/api/intelligence/control-tower", headers=sa_h)
    assert ct.status_code == 200
    data = ct.json()
    assert "summary" in data
    assert len(data["branchComparison"]) >= 3
    assert data["summary"]["totalBays"] >= 5
    blocked = client.post("/api/intelligence/recommend-allocation",
                          json={"branch_id":"BR-01","service_type":"Brakes","start_minutes":1050,
                                "duration_minutes":90,"required_parts":{"PT-102":999999}}, headers=sa_h)
    assert blocked.json()["recommendations"] == []
    assert len(blocked.json()["blockers"]) == 2

    # 2. Constraint-aware recommendation on a working day includes Siva Kumar
    rec = client.post(
        "/api/intelligence/recommend-allocation",
        json={"branch_id": "BR-01", "service_type": "Brakes", "target_date": "2026-12-20"},
        headers=sa_h,
    )
    assert rec.status_code == 200
    assert rec.json()["requiresHumanApproval"] is True
    assert any(r["techName"] == "Siva Kumar" for r in rec.json()["recommendations"])

    # 3. On 2026-12-25 (EMP-01 has approved leave from Phase 8 test), Siva Kumar is excluded
    rec_leave = client.post(
        "/api/intelligence/recommend-allocation",
        json={"branch_id": "BR-01", "service_type": "Brakes", "target_date": "2026-12-25"},
        headers=sa_h,
    )
    assert rec_leave.status_code == 200
    assert all(r["techId"] != "EMP-01" for r in rec_leave.json()["recommendations"])


def test_smart_cctv_isolation_and_human_review_gate(client: TestClient):
    adm_token = _login(client, "admin.chennai@garageos.in").json()["accessToken"]
    cbe_token = _login(client, "admin.coimbatore@garageos.in").json()["accessToken"]
    adm_h = {"Authorization": f"Bearer {adm_token}"}
    cbe_h = {"Authorization": f"Bearer {cbe_token}"}

    # Branch isolation: Chennai admin sees only BR-01 cameras
    cams = client.get("/api/cctv/cameras", headers=adm_h).json()
    assert all(c["branchId"] == "BR-01" for c in cams)
    assert client.get("/api/cctv/cameras?branch_id=BR-02", headers=adm_h).status_code == 403

    # ANPR detection always enters Pending Review
    ev = client.post(
        "/api/cctv/events",
        json={"camera_id": "CAM-01", "event_type": "ANPR_DETECTED", "detected_plate": "TN 09 CK 4821", "confidence": 0.96},
        headers=adm_h,
    )
    assert ev.status_code == 201
    ev_id = ev.json()["id"]
    assert ev.json()["reviewStatus"] == "Pending Review"

    # Cross-branch review denied
    assert client.post(f"/api/cctv/events/{ev_id}/review", json={"decision": "Confirmed"}, headers=cbe_h).status_code == 403

    # Authorized confirmation links event to job card
    rev = client.post(
        f"/api/cctv/events/{ev_id}/review",
        json={"decision": "Confirmed", "linked_job_id": "RO-1048"},
        headers=adm_h,
    )
    assert rev.status_code == 200
    assert rev.json()["reviewStatus"] == "Confirmed"
    assert rev.json()["linkedJobId"] == "RO-1048"


def test_digital_twin_scene_and_branch_isolation(client: TestClient):
    adm_token = _login(client, "admin.chennai@garageos.in").json()["accessToken"]
    adm_h = {"Authorization": f"Bearer {adm_token}"}

    # Authorized BR-01 scene includes bays, 3D cameras, and replay events
    scene = client.get("/api/digital-twin/BR-01", headers=adm_h)
    assert scene.status_code == 200
    body = scene.json()
    assert body["branch"]["name"] == "Chennai Central"
    assert len(body["bays"]) >= 3
    assert len(body["cameras"]) >= 2
    assert "x" in body["cameras"][0]["position"]
    assert isinstance(body["replayEvents"], list)

    # Cross-branch access denied
    assert client.get("/api/digital-twin/BR-02", headers=adm_h).status_code == 403


def test_ai_copilot_evidence_backed_and_branch_isolated(client: TestClient):
    sa_token = _login(client, "superadmin@garageos.in").json()["accessToken"]
    adm_token = _login(client, "admin.chennai@garageos.in").json()["accessToken"]
    sa_h = {"Authorization": f"Bearer {sa_token}"}
    adm_h = {"Authorization": f"Bearer {adm_token}"}

    # 1. Super Admin asks branch revenue question -> sees all authorized branches & source IDs
    rev_q = client.post("/api/copilot/ask", json={"question": "Which branch generated the highest revenue?"}, headers=sa_h)
    assert rev_q.status_code == 200
    assert rev_q.json()["supported"] is True
    assert rev_q.json()["requiresHumanApproval"] is True
    assert len(rev_q.json()["sources"]) >= 3

    # 2. Branch Admin (BR-01) asks same question -> strictly scoped to BR-01 only
    br_q = client.post("/api/copilot/ask", json={"question": "Which branch generated the highest revenue?"}, headers=adm_h)
    assert br_q.status_code == 200
    assert [s["id"] for s in br_q.json()["sources"]] == ["BR-01"]

    # 3. Predictive inventory reorder recommendations
    pred = client.get("/api/copilot/predictive-inventory", headers=adm_h)
    assert pred.status_code == 200
    assert pred.json()["requiresHumanApproval"] is True

    # 4. Unsupported out-of-domain question returns supported=False cleanly
    unk = client.post("/api/copilot/ask", json={"question": "Where is the moon?"}, headers=adm_h)
    assert unk.status_code == 200
    assert unk.json()["supported"] is False


def test_production_readiness_and_security_headers(client: TestClient):
    res = client.get("/api/health/ready")
    assert res.status_code == 200
    assert res.json()["status"] == "ready"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"

@pytest.mark.parametrize(("email", "role"), [
    ("superadmin@garageos.in", "super_admin"),
    ("owner@garageos.in", "business_admin"),
    ("advisor.chennai@garageos.in", "service_advisor"),
    ("admin.chennai@garageos.in", "branch_admin"),
    ("parts.chennai@garageos.in", "parts_store"),
    ("billing.chennai@garageos.in", "billing"),
    ("finance.chennai@garageos.in", "accounts_finance"),
    ("tech.chennai@garageos.in", "technician"),
    ("rahul.menon@example.in", "customer"),
    ("manager.chennai@garageos.in", "workshop_manager"),
])
def test_workspace_sign_in(client, email, role):
    payload = {"email": email, "password": "GarageOS@2026", "role_key": role}
    wrong = "business_admin" if role != "business_admin" else "technician"
    denied = client.post("/api/auth/login", json={**payload, "role_key": wrong})
    assert denied.status_code == 403 and "accessToken" not in denied.json()
    signed_in = client.post("/api/auth/login", json=payload)
    assert signed_in.status_code == 200
    headers = {"Authorization": f"Bearer {signed_in.json()['accessToken']}"}
    assert client.get("/api/auth/me", headers=headers).json()["roleKey"] == role


def test_private_workspace_isolation(client):
    def headers(email):
        return {"Authorization": f"Bearer {_login(client, email).json()['accessToken']}"}
    staff = headers("advisor.chennai@garageos.in")
    other = headers("admin.coimbatore@garageos.in")
    customer = headers("rahul.menon@example.in")
    value = {"jobs": [{"id": str(uuid.uuid4())}]}
    assert client.put("/api/state", json={"payload": value}, headers=staff).is_success
    assert client.get("/api/state", headers=staff).json()["payload"] == value
    for viewer in (other, customer):
        assert client.get("/api/state", headers=viewer).json()["payload"] != value



def test_session_scope_and_evidence(client):
    token = _login(client, "advisor.chennai@garageos.in").json()["accessToken"]
    headers = {"Authorization": "Bearer " + token}
    with client.websocket_connect("/api/workshop/ws") as ws:
        ws.send_text(token)
        assert ws.receive_json() == {"event": "ready"}
    with client.websocket_connect("/api/workshop/ws") as ws:
        ws.send_text("invalid")
        assert ws.receive()["code"] == 1008
    url = "/api/vehicles/VH-201/evidence?title=Intake"
    pdf = b"%PDF-1.4 test"
    upload = client.post(url, headers={**headers, "Content-Type": "application/pdf"}, content=pdf)
    assert upload.status_code == 201
    path = upload.json()["url"]
    assert client.get(path, headers=headers).content == pdf
    other = _login(client, "admin.coimbatore@garageos.in").json()["accessToken"]
    assert client.get(path, headers={"Authorization": "Bearer " + other}).status_code == 403
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get(path, headers=headers).status_code == 401


def test_reserve_release_consume(client):
    token = _login(client, "parts.chennai@garageos.in").json()["accessToken"]
    headers = {"Authorization": "Bearer " + token}
    def move(action, qty):
        return client.post("/api/inventory/parts/PT-102/reservation/" + action,
                           json={"qty": qty, "job_id": "RO-1048"}, headers=headers)
    held = move("reserve", 2).json()
    assert held["held"] == 2
    assert move("consume", 3).status_code == 409
    assert move("release", 1).json()["available"] == held["available"] + 1
    assert move("consume", 1).json()["held"] == 0
    assert move("release", 1).status_code == 409


def test_customer_has_no_staff_reports(client):
    token = _login(client, "rahul.menon@example.in").json()["accessToken"]
    headers = {"Authorization": "Bearer " + token}
    for route in ("workforce/payroll", "finance/pnl", "workforce/employees", "portal/loyalty/CU-102"):
        assert client.get("/api/" + route, headers=headers).status_code == 403
