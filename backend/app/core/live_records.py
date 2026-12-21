"""Suppress legacy fixture IDs at query time. Do not delete existing records."""
from sqlalchemy import event, and_, or_, not_
from sqlalchemy.orm import with_loader_criteria
from app.core.config import settings
from app.core.database import SessionLocal, engine
from app.models.core import JobCard, Customer, Vehicle, Part, Invoice
from app.models.inventory import Supplier
from app.models.workforce import Employee, PayrollRun
from app.models.wash import WashBooking
from app.models.cctv import Camera, CameraEvent

if engine.dialect.name == "postgresql" and not settings.seed_demo:
    samples = {
        Customer: or_(and_(Customer.id.in_(["CU-101","CU-102","CU-103","CU-104"]),Customer.email.like("%@example.in")),
                      and_(Customer.email=="vikram.r@example.in",Customer.name=="Vikramaditya R")),
        Invoice: Invoice.job_id=="RO-TEST-FIN",
        PayrollRun: PayrollRun.employee_id.in_(["EMP-01","EMP-02","EMP-03"]),
        Vehicle: Vehicle.id.in_(["VH-201","VH-202","VH-203","VH-204","VH-205"]),
        JobCard: or_(JobCard.id.in_(["RO-1048","RO-1047","RO-1046","RO-1045","RO-1049","RO-1050"]),
                     and_(JobCard.reg=="TN 09 CK 4821",JobCard.customer=="Rahul Menon",JobCard.vehicle=="Hyundai Creta SX",
                          or_(JobCard.division=="wash", JobCard.service=="40,000 km Periodic Service"))),
        Part: Part.id.in_(["PT-101","PT-102","PT-201"]),
        Supplier: Supplier.id.in_(["SUP-01","SUP-02"]),
        Employee: Employee.id.in_(["EMP-01","EMP-02","EMP-03"]),
        WashBooking: or_(WashBooking.id.in_(["WB-2036","WB-2037"]),
                         and_(WashBooking.vehicle_reg=="TN 09 CK 4821", WashBooking.customer_name=="Rahul Menon",
                              WashBooking.vehicle_name=="Hyundai Creta SX")),
        Camera: Camera.protocol=="SIMULATED",
        CameraEvent: CameraEvent.camera_id.in_([f"CAM-{n:02}" for n in range(1,11)]),
    }

    @event.listens_for(SessionLocal, "do_orm_execute")
    def restrict_fixtures(query):
        if query.is_select and not query.is_column_load:
            query.statement = query.statement.options(*(
                with_loader_criteria(model,not_(condition),include_aliases=True)
                for model,condition in samples.items()))

