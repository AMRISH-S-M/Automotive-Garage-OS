from fastapi.testclient import TestClient
from app.main import app


def login(client, name):
    result = client.post("/api/auth/login",json={"email":name+"@garageos.in","password":"GarageOS@2026"})
    assert result.status_code==200
    return {"Authorization":"Bearer "+result.json()["accessToken"]}


def test_branch_editors_and_session():
    with TestClient(app) as c:
        advisor = login(c,"advisor.chennai")
        admin = login(c,"admin.chennai")
        other = login(c,"admin.coimbatore")
        assert c.post("/api/operations/activity",headers=advisor,json={"module":"Workshop"}).is_success
        assert c.post("/api/operations/activity",headers=advisor,json={"module":"Customers"}).is_success
        assert c.post("/api/operations/device/enrol/options",headers=advisor).is_success
        assert not c.post("/api/operations/device/enrol/verify",headers=advisor,json={}).is_success
        contact = dict(id="CU-check",name="Test",phone="0000000000",email="test@example.invalid",branch="BR-01")
        car = dict(id="VH-check",owner=contact["id"],reg="TEST-01",make="Test",model="Car",year="2023",km="200",branch="BR-01")
        records=[dict(table="customers",row=contact),dict(table="vehicles",row=car)]
        assert c.post("/api/directory",headers=advisor,json=records).is_success
        assert c.get("/api/directory",headers=other).json()["customers"]==[]
        assert any(r["reg"]=="TEST-01" for r in c.get("/api/directory",headers=admin).json()["vehicles"])
        assert c.post("/api/operations/send",headers=advisor,json={"customer":"CU-check","message":"Test","channel":"SMS","branch":"BR-01"}).status_code==403
        part=dict(id="PT-check",branch="BR-01",oem="TEST-SKU",price=500,stock=0,reserved=0,min=1,name="Tool")
        edit=dict(table="parts",row=part)
        assert c.post("/api/directory",headers=advisor,json=[edit]).status_code==403
        assert c.post("/api/directory",headers=admin,json=[edit]).is_success
        edit["revision"]=1
        part["price"]=650
        assert c.post("/api/directory",headers=admin,json=[edit]).is_success
        assert c.post("/api/directory",headers=admin,json=[edit]).status_code==409
        assert c.post("/api/directory",headers=admin,json=[dict(edit,revision=2,delete=True)]).is_success
        assert c.post("/api/auth/logout",headers=advisor).is_success
        sessions=c.get("/api/operations/attendance",headers=admin).json()
        assert any(row.get("module")=="Workshop" and row.get("logout") for row in sessions)
        assert not any(row.get("module")=="Workshop" for row in c.get("/api/operations/attendance",headers=other).json())


def test_receipt_references():
    with TestClient(app) as c:
        cashier=login(c,"billing.chennai")
        job=c.post("/api/workshop/jobs",headers=login(c,"advisor.chennai"),json=dict(branch_id="BR-01",service="Inspection",customer="Test",vehicle="Car",reg="TEST-02")).json()
        response=c.post("/api/finance/invoices",headers=cashier,json=dict(workspace=True,branch_id="BR-01",job_id=job["id"],customer="Test",items=[dict(qty=1,rate=1000)]))
        inv=response.json()["id"]
        path="/api/finance/invoices/"+inv+"/payments"
        assert c.post(path,headers=cashier,json={"payments":[dict(mode="UPI",amount=300)]}).status_code==409
        rows=[dict(mode="UPI",amount=300,reference_no="UPI-1"),dict(mode="Debit card",amount=600,reference_no="POS-2"),dict(mode="Cash",amount=280)]
        assert c.post(path,headers=cashier,json={"payments":rows}).json()["balance"]==0
        saved=next(b for b in c.get("/api/directory",headers=cashier).json()["bills"] if b["id"]==inv)
        assert saved["paid"]==1180 and len(saved["entries"])==3

