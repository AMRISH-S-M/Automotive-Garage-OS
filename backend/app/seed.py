from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.auth import User, UserBranchAccess
from app.models.cctv import Camera
from app.models.core import Branch, Customer, JobCard, Organization, Part, Vehicle
from app.models.finance import ServiceCatalogItem
from app.models.inventory import Supplier
from app.models.wash import WashBooking, WashService
from app.models.workforce import Employee
from app.models.workshop import ServiceBay


DEFAULT_DEMO_PASSWORD = "GarageOS@2026"


def seed_initial_data(db: Session) -> None:
    if db.scalar(select(Organization).limit(1)) is None:
        org = Organization(id="ORG-01", name="Automotive Garage OS India")
        db.add(org)
        db.flush()

        branches = [
            Branch(
                id="BR-01",
                organization_id="ORG-01",
                name="Chennai Central",
                city="Chennai",
                phone="+91 44 4012 8801",
                manager="Arjun Nair",
                repair_bays=6,
                wash_bays=3,
            ),
            Branch(
                id="BR-02",
                organization_id="ORG-01",
                name="Coimbatore West",
                city="Coimbatore",
                phone="+91 422 254 9120",
                manager="Kavitha Sundaram",
                repair_bays=4,
                wash_bays=2,
            ),
            Branch(
                id="BR-03",
                organization_id="ORG-01",
                name="Madurai South",
                city="Madurai",
                phone="+91 452 248 7740",
                manager="Karthik Raja",
                repair_bays=4,
                wash_bays=2,
            ),
        ]
        db.add_all(branches)
        db.flush()

        customers = [
            Customer(id="CU-101", branch_id="BR-01", name="Rahul Menon", phone="+91 98401 11201", email="rahul.menon@example.in", tier="Gold"),
            Customer(id="CU-102", branch_id="BR-01", name="Priya Krishnan", phone="+91 98401 22302", email="priya.k@example.in", tier="Silver"),
            Customer(id="CU-103", branch_id="BR-02", name="Suresh Babu", phone="+91 98422 33403", email="suresh.b@example.in", tier="Standard"),
            Customer(id="CU-104", branch_id="BR-03", name="Ananya Devi", phone="+91 98452 44504", email="ananya.d@example.in", tier="Platinum"),
        ]
        db.add_all(customers)
        db.flush()

        vehicles = [
            Vehicle(id="VH-201", customer_id="CU-101", reg_no="TN 09 CK 4821", make="Hyundai", model="Creta SX", fuel="Diesel", year=2022, odometer_km=34200),
            Vehicle(id="VH-202", customer_id="CU-101", reg_no="TN 09 DK 9012", make="Honda", model="City ZX", fuel="Petrol", year=2023, odometer_km=18400),
            Vehicle(id="VH-203", customer_id="CU-102", reg_no="TN 01 AB 7710", make="Tata", model="Nexon EV", fuel="Electric", year=2024, odometer_km=9200),
            Vehicle(id="VH-204", customer_id="CU-103", reg_no="TN 38 EF 3190", make="Mahindra", model="XUV700", fuel="Diesel", year=2023, odometer_km=27600),
            Vehicle(id="VH-205", customer_id="CU-104", reg_no="TN 58 GH 6543", make="Maruti", model="Grand Vitara", fuel="Hybrid", year=2024, odometer_km=11800),
        ]
        db.add_all(vehicles)
        db.commit()

    seed_auth_users(db)
    seed_operations_jobs(db)
    seed_service_bays(db)
    seed_inventory_and_suppliers(db)
    seed_service_catalog(db)
    seed_wash_services(db)
    seed_employees(db)
    seed_cameras(db)


def seed_operations_jobs(db: Session) -> None:
    existing_jobs = set(db.scalars(select(JobCard.id)).all())
    sample_jobs = [
        JobCard(
            id="RO-1048",
            organization_id="ORG-01",
            branch_name="Chennai Central",
            division="repair",
            service="40,000 km Periodic Service",
            customer="Rahul Menon",
            vehicle="Hyundai Creta SX",
            reg="TN 09 CK 4821",
            tech="Siva Kumar",
            advisor="Meera Iyer",
            bay="Bay 02 · Diagnostics",
            status="In Progress",
            job_date="2026-12-19",
            amount=4800,
            payload={"complaint": "Periodic maintenance & oil change"},
        ),
        JobCard(
            id="RO-1047",
            organization_id="ORG-01",
            branch_name="Chennai Central",
            division="repair",
            service="Brake Pad & Rotor Overhaul",
            customer="Priya Krishnan",
            vehicle="Tata Nexon EV",
            reg="TN 01 AB 7710",
            tech="Farhan Ali",
            advisor="Meera Iyer",
            bay="Bay 03 · Alignment",
            status="Estimate Pending",
            job_date="2026-12-19",
            amount=2650,
            payload={"complaint": "Front brake squeal"},
        ),
        JobCard(
            id="RO-1046",
            organization_id="ORG-01",
            branch_name="Chennai Central",
            division="repair",
            service="Engine Diagnostics & AC Flush",
            customer="Rahul Menon",
            vehicle="Honda City ZX",
            reg="TN 09 DK 9012",
            tech="Siva Kumar",
            advisor="Meera Iyer",
            bay="Bay 04 · Heavy Lift",
            status="QC",
            job_date="2026-12-19",
            amount=3200,
            payload={"complaint": "Check engine warning lamp"},
        ),
        JobCard(
            id="RO-1045",
            organization_id="ORG-01",
            branch_name="Coimbatore West",
            division="repair",
            service="Suspension & Alignment Check",
            customer="Suresh Babu",
            vehicle="Mahindra XUV700",
            reg="TN 38 EF 3190",
            tech="Prakash Raj",
            advisor="Kavitha Sundaram",
            bay="Bay C2 · Diagnostics",
            status="In Progress",
            job_date="2026-12-19",
            amount=3900,
            payload={"complaint": "Pulling left on highway"},
        ),
        JobCard(
            id="RO-1049",
            organization_id="ORG-01",
            branch_name="Madurai South",
            division="repair",
            service="Hybrid Battery & Drivetrain Audit",
            customer="Ananya Devi",
            vehicle="Maruti Grand Vitara",
            reg="TN 58 GH 6543",
            tech="Karthik Raja",
            advisor="Karthik Raja",
            bay="Bay M1 · Lift",
            status="In Progress",
            job_date="2026-12-19",
            amount=4100,
            payload={"complaint": "Scheduled 10,000 km inspection"},
        ),
        JobCard(
            id="RO-1050",
            organization_id="ORG-01",
            branch_name="Chennai Central",
            division="repair",
            service="Ceramic Brake & Wheel Alignment",
            customer="Rahul Menon",
            vehicle="BMW 330Li M-Sport",
            reg="TN 09 GT 7722",
            tech="Siva Kumar",
            advisor="Meera Iyer",
            bay="Bay 06 · Express Service",
            status="In Progress",
            job_date="2026-12-19",
            amount=6400,
            payload={"complaint": "High-speed wheel balancing check"},
        ),
    ]
    missing_jobs = [j for j in sample_jobs if j.id not in existing_jobs]
    if missing_jobs:
        db.add_all(missing_jobs)
        db.commit()


def seed_cameras(db: Session) -> None:
    existing_cams = set(db.scalars(select(Camera.id)).all())
    desired_cams = [
        Camera(id="CAM-01", branch_id="BR-01", name="Entrance Gate ANPR", zone="Entrance", protocol="SIMULATED", stream_url="/hls/chennai-entrance/index.m3u8", pos_x=-11.5, pos_y=3.4, pos_z=9.5),
        Camera(id="CAM-02", branch_id="BR-01", name="Repair Bay Floor Overhead", zone="Repair Bay", protocol="SIMULATED", stream_url="/hls/chennai-bay-floor/index.m3u8", pos_x=-1.5, pos_y=4.8, pos_z=-3.0),
        Camera(id="CAM-04", branch_id="BR-01", name="Wash & Ceramic Glass Booth", zone="Wash Bay", protocol="SIMULATED", stream_url="/hls/chennai-wash-booth/index.m3u8", pos_x=10.5, pos_y=4.2, pos_z=1.5),
        Camera(id="CAM-05", branch_id="BR-01", name="Reception & Lounge Monitor", zone="Reception", protocol="SIMULATED", stream_url="/hls/chennai-reception/index.m3u8", pos_x=-9.2, pos_y=3.8, pos_z=-4.5),
        Camera(id="CAM-06", branch_id="BR-01", name="Parts Vault & Tire Racks", zone="Parts Vault", protocol="SIMULATED", stream_url="/hls/chennai-parts/index.m3u8", pos_x=5.0, pos_y=4.2, pos_z=-9.5),
        Camera(id="CAM-03", branch_id="BR-02", name="Coimbatore Entrance ANPR", zone="Entrance", protocol="SIMULATED", stream_url="/hls/coimbatore-entrance/index.m3u8", pos_x=-11.5, pos_y=3.4, pos_z=9.5),
        Camera(id="CAM-07", branch_id="BR-02", name="Coimbatore Repair Overhead", zone="Repair Bay", protocol="SIMULATED", stream_url="/hls/coimbatore-bay/index.m3u8", pos_x=-1.5, pos_y=4.6, pos_z=-3.0),
        Camera(id="CAM-08", branch_id="BR-02", name="Coimbatore Wash Tunnel", zone="Wash Bay", protocol="SIMULATED", stream_url="/hls/coimbatore-wash/index.m3u8", pos_x=10.5, pos_y=4.2, pos_z=1.5),
        Camera(id="CAM-09", branch_id="BR-03", name="Madurai Entrance ANPR", zone="Entrance", protocol="SIMULATED", stream_url="/hls/madurai-entrance/index.m3u8", pos_x=-11.5, pos_y=3.4, pos_z=9.5),
        Camera(id="CAM-10", branch_id="BR-03", name="Madurai Bay Overhead", zone="Repair Bay", protocol="SIMULATED", stream_url="/hls/madurai-bay/index.m3u8", pos_x=0.0, pos_y=4.6, pos_z=-3.0),
    ]
    missing_cams = [c for c in desired_cams if c.id not in existing_cams]
    if missing_cams:
        db.add_all(missing_cams)
        db.commit()


def seed_employees(db: Session) -> None:
    if db.scalar(select(Employee).limit(1)) is not None:
        return
    db.add_all(
        [
            Employee(id="EMP-01", organization_id="ORG-01", branch_id="BR-01", name="Siva Kumar", role="Senior Technician", phone="+91 98401 55101", skills="Maintenance, Brakes, Engine", experience_years=7, base_salary=15000, hra=4000, epf_eligible=True, esi_eligible=True, pt_applicable=True),
            Employee(id="EMP-02", organization_id="ORG-01", branch_id="BR-01", name="Meera Iyer", role="Service Advisor", phone="+91 98401 55102", skills="Customer Intake, Estimates", experience_years=5, base_salary=22000, hra=8000, epf_eligible=True, esi_eligible=False, pt_applicable=True),
            Employee(id="EMP-03", organization_id="ORG-01", branch_id="BR-02", name="Prakash Raj", role="Workshop Technician", phone="+91 98422 55103", skills="Suspension, Alignment", experience_years=4, base_salary=14000, hra=3500, epf_eligible=True, esi_eligible=True, pt_applicable=True),
        ]
    )
    db.commit()


def seed_wash_services(db: Session) -> None:
    if db.scalar(select(WashService).limit(1)) is None:
        db.add_all(
            [
                WashService(id="WS-01", organization_id="ORG-01", category="Foam Wash", name="Signature Snow Foam Wash", description="pH-neutral foam wash, underbody rinse & microfibre dry", price=650, duration_mins=35),
                WashService(id="WS-02", organization_id="ORG-01", category="Detailing", name="Interior Deep Sanitization & Leather Care", description="Steam clean, upholstery extraction & leather conditioning", price=1850, duration_mins=90),
                WashService(id="WS-03", organization_id="ORG-01", category="Ceramic", name="9H Ceramic Shield & Paint Correction", description="2-stage gloss polish with 9H hydrophobic ceramic coat", price=14500, duration_mins=360),
            ]
        )
        db.flush()

    if db.scalar(select(WashBooking).where(WashBooking.branch_id == "BR-01", WashBooking.status.notin_(["Delivered", "Cancelled"])).limit(1)) is None:
        existing_wb = db.get(WashBooking, "WB-2036")
        if existing_wb:
            existing_wb.status = "Washing"
        else:
            db.add_all(
                [
                    WashBooking(id="WB-2036", branch_id="BR-01", job_card_id="WD-2036", service_id="WS-03", customer_name="Rahul Menon", vehicle_name="BMW 3 Series", vehicle_reg="TN 09 DL 9091", slot_date="2026-12-19", slot_time="11:00", assigned_staff="Nila Selvan", status="Washing"),
                ]
            )
    if db.get(WashBooking, "WB-2037") is None:
        db.add(WashBooking(id="WB-2037", branch_id="BR-02", job_card_id="WD-2037", service_id="WS-01", customer_name="Suresh Babu", vehicle_name="Mahindra XUV700", vehicle_reg="TN 38 EF 3190", slot_date="2026-12-19", slot_time="11:30", assigned_staff="Prakash Raj", status="Washing"))
    db.commit()


def seed_service_catalog(db: Session) -> None:
    if db.scalar(select(ServiceCatalogItem).limit(1)) is not None:
        return
    db.add_all(
        [
            ServiceCatalogItem(id="SRV-01", organization_id="ORG-01", division="repair", name="Periodic General Service", base_rate=2500, gst_rate=0.18),
            ServiceCatalogItem(id="SRV-02", organization_id="ORG-01", division="repair", name="Brake Pad & Rotor Overhaul", base_rate=1800, gst_rate=0.18),
            ServiceCatalogItem(id="SRV-03", organization_id="ORG-01", division="wash", name="Signature Foam & Interior Detail", base_rate=1200, gst_rate=0.18),
        ]
    )
    db.commit()


def seed_inventory_and_suppliers(db: Session) -> None:
    if db.scalar(select(Supplier).limit(1)) is None:
        db.add_all(
            [
                Supplier(id="SUP-01", organization_id="ORG-01", name="Bosch Auto Spares India", contact_person="Ramesh V", phone="+91 44 2625 9000", gstin="33AABCB1234F1Z5", credit_days=30),
                Supplier(id="SUP-02", organization_id="ORG-01", name="TVS Mobility Parts", contact_person="Senthil K", phone="+91 44 2811 4400", gstin="33AAACT5678G1Z2", credit_days=45),
            ]
        )
        db.flush()

    if db.scalar(select(Part).limit(1)) is None:
        db.add_all(
            [
                Part(id="PT-101", organization_id="ORG-01", branch_name="Chennai Central", oem="BOSCH-5W30", name="Synthetic Engine Oil 5W-30 (1L)", category="Lubricants", stock=18, reorder=6, cost=520, price=790),
                Part(id="PT-102", organization_id="ORG-01", branch_name="Chennai Central", oem="HYU-BP-CR", name="Creta Front Brake Pad Set", category="Brakes", stock=4, reorder=3, cost=1850, price=2750),
                Part(id="PT-201", organization_id="ORG-01", branch_name="Coimbatore West", oem="BOSCH-5W30", name="Synthetic Engine Oil 5W-30 (1L)", category="Lubricants", stock=24, reorder=6, cost=520, price=790),
            ]
        )
    db.commit()


def seed_service_bays(db: Session) -> None:
    existing_map = {b.id: b for b in db.scalars(select(ServiceBay)).all()}
    desired_bays = [
        ServiceBay(id="BAY-01", branch_id="BR-01", name="Bay 01 · Lift", category="General Repair", status="Available"),
        ServiceBay(id="BAY-02", branch_id="BR-01", name="Bay 02 · Diagnostics", category="Diagnostics", status="Occupied", current_job_id="RO-1048"),
        ServiceBay(id="BAY-03", branch_id="BR-01", name="Bay 03 · Alignment", category="Wheel & Brake", status="Occupied", current_job_id="RO-1047"),
        ServiceBay(id="BAY-04", branch_id="BR-01", name="Bay 04 · Heavy Lift", category="Engine & Gearbox", status="Occupied", current_job_id="RO-1046"),
        ServiceBay(id="BAY-05", branch_id="BR-01", name="Bay 05 · EV High-Voltage", category="EV & Hybrid", status="Available"),
        ServiceBay(id="BAY-06", branch_id="BR-01", name="Bay 06 · Express Service", category="Express Pit", status="Occupied", current_job_id="RO-1050"),
        ServiceBay(id="BAY-C1", branch_id="BR-02", name="Bay C1 · Lift", category="General Repair", status="Available"),
        ServiceBay(id="BAY-C2", branch_id="BR-02", name="Bay C2 · Diagnostics", category="Diagnostics", status="Occupied", current_job_id="RO-1045"),
        ServiceBay(id="BAY-C3", branch_id="BR-02", name="Bay C3 · Alignment", category="Wheel & Brake", status="Available"),
        ServiceBay(id="BAY-C4", branch_id="BR-02", name="Bay C4 · Express Lift", category="Express Pit", status="Available"),
        ServiceBay(id="BAY-M1", branch_id="BR-03", name="Bay M1 · Lift", category="General Repair", status="Occupied", current_job_id="RO-1049"),
        ServiceBay(id="BAY-M2", branch_id="BR-03", name="Bay M2 · Diagnostics", category="Diagnostics", status="Available"),
        ServiceBay(id="BAY-M3", branch_id="BR-03", name="Bay M3 · Wheel Care", category="Wheel & Brake", status="Available"),
        ServiceBay(id="BAY-M4", branch_id="BR-03", name="Bay M4 · Express Service", category="Express Pit", status="Available"),
    ]
    changed = False
    for desired in desired_bays:
        cur = existing_map.get(desired.id)
        if cur is None:
            db.add(desired)
            changed = True
        elif desired.status == "Occupied" and desired.current_job_id and not cur.current_job_id:
            cur.status = "Occupied"
            cur.current_job_id = desired.current_job_id
            changed = True
    if changed:
        db.commit()


def seed_auth_users(db: Session) -> None:
    existing_emails = set(db.scalars(select(User.email)).all())
    pwd_hash = hash_password(DEFAULT_DEMO_PASSWORD)
    users_spec = [
        ("USR-01", "superadmin@garageos.in", "Aditya Menon", "super_admin", ["BR-01", "BR-02", "BR-03"]),
        ("USR-11", "owner@garageos.in", "Vikramaditya Menon", "business_admin", ["BR-01", "BR-02", "BR-03"]),
        ("USR-02", "admin.chennai@garageos.in", "Arjun Nair", "branch_admin", ["BR-01"]),
        ("USR-03", "advisor.chennai@garageos.in", "Meera Iyer", "service_advisor", ["BR-01"]),
        ("USR-04", "manager.chennai@garageos.in", "Vikram Rao", "workshop_manager", ["BR-01"]),
        ("USR-05", "parts.chennai@garageos.in", "Dinesh Kumar", "parts_store", ["BR-01"]),
        ("USR-06", "billing.chennai@garageos.in", "Sneha Pillai", "billing", ["BR-01"]),
        ("USR-07", "finance.chennai@garageos.in", "Raghavendra S", "accounts_finance", ["BR-01"]),
        ("USR-08", "tech.chennai@garageos.in", "Siva Kumar", "technician", ["BR-01"]),
        ("USR-09", "rahul.menon@example.in", "Rahul Menon", "customer", ["BR-01"]),
        ("USR-10", "admin.coimbatore@garageos.in", "Kavitha Sundaram", "branch_admin", ["BR-02"]),
    ]

    added = False
    for uid, email, name, role_key, branch_ids in users_spec:
        if email in existing_emails:
            continue
        db.add(
            User(
                id=uid,
                organization_id="ORG-01",
                email=email,
                full_name=name,
                password_hash=pwd_hash,
                role_key=role_key,
                is_active=True,
            )
        )
        db.flush()
        for bid in branch_ids:
            db.add(UserBranchAccess(user_id=uid, branch_id=bid))
        added = True

    if added:
        db.commit()
