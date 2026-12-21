# Automotive Garage OS — Complete Phase-by-Phase Development Blueprint

**Product Name:** Automotive Garage OS  
**Category:** Automotive Workshop Management / Garage ERP / Smart CCTV / 3D Digital Twin  
**Target Market:** Independent garages, multi-branch automotive service centres, repair workshops, and car wash/detailing businesses.

---

## Core Design & Engineering Mandate (Bespoke Product Craft)

Every phase, screen, and feature of **Automotive Garage OS** must adhere to our mandatory craft standard:
- **No Generic Obsidian / Flat Dark Templates:** Never use plain `#000`/`#101720` flat dark themes. Establish a signature, classic **Automotive Atelier** aesthetic—tactile surfaces, warm architectural contrast (e.g., brushed titanium, warm parchment/slate, machined brass/copper, motorsport telemetry accents), crisp typography, and purposeful depth.
- **Unmistakably Unique & Classic:** Every workflow—from Job Cards and Inspection to Billing and the 3D Digital Twin—must feel purpose-built, fast, and delightful ("This is what the thing is like").
- **Zero-Friction Efficiency:** Minimal clicks, keyboard/quick-action friendly, smart defaults, and role-tailored clarity for Advisors, Technicians, Managers, Billing, and Customers.
- **Connected Operating System:** Customer, Vehicle, Job Card, Technician, Bay, Inventory, Invoice, CCTV Event, and 3D Digital Twin are unified through one consistent data model.

---

## Implementation checkpoint ? 20 December 2026

The local preview now uses Neon PostgreSQL. Migration 002_sessions adds revocation and vehicle evidence storage and protects audit and stock history against ordinary edits. The Branch records workspace action queries backend records. Workshop notifications trigger an authorized refresh of shared jobs. Other workspace tables still use per-account snapshots.

| Phase | Implemented in this pass | Remaining acceptance work |
|---|---|---|
| 0?1 | Startup guide, Neon configuration, Alembic baseline and migration | Finish frontend decomposition and replace isolated workspace tables with domain API operations |
| 2 | Logout revocation, branch-scoped socket events, portal permissions and narrower account administration | Verify tenant boundaries on all routes, remove existing demo credentials and run a security review |
| 3 | Vehicle search, protected evidence uploads and downloads, expanded passport | Connect all intake screens, add file scanning and retention controls |
| 4 | Live shared-job refresh, latest revision decisions, bay locks, QC and delivery checks | Enforce the full workflow on every write path, including generic job updates |
| 5 | Reservation, consumption and release API with stock locks and movement history | Integrate all stores screens, supplier invoices, automated alerts and concurrent load tests |
| 6 | Credit limits, line and payment checks, credit-adjusted invoiced totals | Full ledger, daily reconciliation, payments and tax validation |
| 7 | Scheduled slot capacity and stage checks | Complete staffing, QC, billing and duration-aware scheduling |
| 8 | Restricted payroll, downloadable text payslips and rework counts | Attendance corrections, labour times and statutory validation |
| 9 | Partial settlements and supplier payment checks | Evidence workflow and supplier quality, delivery and returns analytics |
| 10 | Customer ownership checks and journey lookup | Online payment, receipts, automatic reminders and live customer updates |
| 11 | Part quantities, operating hours and equipment name filtering | Conflict-free scheduling and rescheduling across shifts |
| 12?13 | Existing simulated camera and 3D walkthrough retained | Real cameras, recorded video, detection pipeline, scene realism and continuous synchronization |
| 14 | Branch insights from the existing backend with record references | Predictive models and approval execution |
| 15 | Isolated PostgreSQL test schema and readiness check | Backups, restore drills, monitoring, onboarding, performance and security sign-off |

Docker work is excluded by request.

## Phase-by-Phase Execution Plan

Each phase is executed sequentially, verified with automated checks/builds, and reported upon completion before starting the next phase.

### Phase 0 — Existing MVP Audit, Branding & Product Foundation
- **Status:** In Progress
- **Scope:**
  - Extract and audit all 16 source files in `src/` (`App.tsx`, `pitlane*.ts/tsx`), `public/` assets, and `scripts/pitlane-demo-checks.cjs`.
  - Document exact MVP coverage, technical gaps, and modularization strategy.
  - Lock project branding to **Automotive Garage OS** and establish the `bespoke-product-craft` skill & workspace rule.
  - Verify baseline TypeScript compilation and Vite build.

### Phase 1 — Signature Design System, Modular Frontend & Backend Foundation
- **Scope:**
  - Replace the generic `#101720` dark/cyan palette with the signature **Automotive Garage OS** bespoke design system (distinctive tactile surfaces, classic typography, refined telemetry/status tokens).
  - Modularize `src/App.tsx` (currently 105 KB) into clean domain modules (`features/workshop`, `features/wash`, `features/inventory`, `features/billing`, `features/customers`, `features/admin`, `components/ui`).
  - Set up **Python + FastAPI** backend, **PostgreSQL** database, **SQLAlchemy** ORM, **Alembic** migrations, and OpenAPI docs.
  - Connect React frontend to FastAPI so core data persists across refreshes and server restarts.

### Phase 2 — Authentication, Server-Side RBAC & Branch Isolation
- **Scope:**
  - Implement secure user registration, login/logout, password hashing, and JWT/session management.
  - Enforce all 10 role permissions on the backend (Super Admin, Branch Admin, Service Advisor, Workshop Manager, Parts & Store, Billing, Accounts & Finance, Technician, Customer, Portal).
  - Enforce strict organization & branch-level data isolation on every API endpoint.
  - Implement immutable `audit_logs` for all critical operational and financial actions.

### Phase 3 — Customer & Vehicle Digital Passport Foundation
- **Scope:**
  - Persistent Customer & Vehicle APIs with multi-vehicle ownership, registration/VIN search, and duplicate prevention.
  - Unified **Vehicle Digital Passport** aggregating workshop visits, car wash/detailing visits, complaints, parts replaced, estimates, invoices, and photos.
  - Protected document & photo upload pipeline.

### Phase 4 — Workshop & Job Card Productionization
- **Scope:**
  - Full 18-step workshop workflow API: Intake → Condition Evidence (front/rear/sides/odometer/fuel/keys) → Job Card → Diagnosis → Versioned Estimates → Customer Approval/Partial Approval → Parts & Technician Allocation → Service Execution → Additional Work Approval → Quality Control → Delivery.
  - Real-time status updates via WebSockets.

### Phase 5 — Transaction-Safe Inventory & Procurement
- **Scope:**
  - Parts catalogue, multi-branch stock records, and immutable `stock_movements` ledger.
  - Concurrency-safe stock reservation/deduction (row-level locking / atomic transactions) to prevent overselling.
  - End-to-end procurement: Purchase Request → Approval → Purchase Order → Goods Receipt → Supplier Invoice → Inter-branch Stock Transfers & Low-Stock Alerts.

### Phase 6 — Billing, Finance & Indian GST Compliance
- **Scope:**
  - Invoice engine with role-restricted master pricing (only Super Admin / Owner / Branch Manager can edit master service/labor rates).
  - Configurable GST rules (CGST/SGST/IGST), discounts, split payments (e.g., Cash + UPI + Card reconciling to one invoice), refunds, and credit notes.
  - Non-destructive financial ledger, expenses, supplier payables, daily closing, and Branch P&L reporting.

### Phase 7 — Car Wash & Detailing Productionization
- **Scope:**
  - Wash & detailing service catalogue, slot booking, walk-in queue, employee allocation, QC, and billing.
  - Full integration into the unified Customer Profile and Vehicle Digital Passport.

### Phase 8 — Employee, Workforce & Statutory Payroll
- **Scope:**
  - Employee records, shifts, attendance (check-in/out, corrections, approvals), and leave management.
  - Technician productivity metrics (assigned vs. completed, labor hours, rework, QC pass rate).
  - Statutory payroll engine (salary structure, allowances, overtime, incentives, EPF, ESI, Professional Tax, payslips).

### Phase 9 — Insurance Claims & Supplier Operations
- **Scope:**
  - Accident intake, damage evidence, claim registration, surveyor coordination, deductible/settlement tracking.
  - Supplier performance analytics (pricing, delivery time, quality, return rate) and payment tracking.

### Phase 10 — Customer Portal & Behavior-Based Retention Engine
- **Scope:**
  - Independent Customer Portal: login, vehicle garage, online booking, live **Vehicle Journey Tracker** (driven by real workflow events), estimate approval, invoice/receipt download, online payment, feedback & complaints.
  - Consent-aware retention engine (service reminders, wash-to-workshop cross-sell, at-risk customer follow-ups, loyalty/membership).

### Phase 11 — Intelligent Control Tower & Constraint-Aware Scheduling
- **Scope:**
  - Unified executive Control Tower combining workshop, car wash, finance, inventory, and branch comparisons.
  - Constraint-aware bay & technician allocation recommendations (matching skills, equipment, bay compatibility, parts availability, and duration).

### Phase 12 — Smart CCTV Integration
- **Scope:**
  - Camera registration, ONVIF discovery, RTSP streaming via **MediaMTX**, and simulated camera streams for dev/demo.
  - **OpenCV + FFmpeg** pipeline for vehicle entry/exit detection, ANPR (number plate recognition), and bay occupancy events linked to job cards with human-review confidence gates.

### Phase 13 — 3D Garage Digital Twin
- **Scope:**
  - Interactive 3D garage environments (Chennai Central, Coimbatore West, Madurai South) built with **Blender + Three.js / React Three Fiber**.
  - Overhead 3D view, first-person walkthrough, clickable 3D CCTV cameras opening live/recorded feeds, live bay occupancy & vehicle synchronization, and historical event replay.

### Phase 14 — AI Decision Copilot & Predictive Intelligence
- **Scope:**
  - Natural-language business intelligence copilot grounded strictly in authorized branch database records with source citations.
  - Predictive inventory reorder recommendations, delay root-cause analysis, and retention insights (with human approval required for all actions).

### Phase 15 — Production Hardening & Commercial Readiness
- **Scope:**
  - Security & penetration audit, load/performance testing, automated backup & disaster recovery, monitoring/alerting, Docker deployment pipelines, and multi-tenant onboarding.
