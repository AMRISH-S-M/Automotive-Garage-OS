# Automotive Garage OS — Production Deployment Guide

## Local Neon preview

Set a TLS-enabled `postgresql+psycopg://` connection in `DATABASE_URL` and a unique random `SECRET_KEY` in the untracked `backend/.env`. Keep the signing key stable across API workers. Changing it signs out all users.

From the backend directory with the virtual environment active, run the following commands.

```powershell
python -m alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

From the project root run `npm.cmd run dev -- --host 127.0.0.1`. Check `/api/health/ready` for PostgreSQL. The Vite proxy forwards HTTP and WebSocket traffic. A deployment proxy must support upgrades on `/api/workshop/ws`.

PostgreSQL demo seeding defaults off. Rotate any existing demo credentials before public deployment. SQLite preview records remain separate.

Run `python -m pytest -q` in the backend environment for isolated local tests. Setting `GARAGE_TEST_NEON=1` creates a random test schema using the configured PostgreSQL connection, applies migrations, loads fixtures and removes that schema on normal process exit. Use a direct connection that accepts a session search path.

## Recommended Architecture (No Docker Required)

For most workshops and multi-branch SaaS deployments, **managed PaaS + Neon PostgreSQL** is the fastest, lowest-maintenance setup:

1. **Database (Neon PostgreSQL):**
   - Already configured via `DATABASE_URL` in `backend/.env`.
   - Use Neon's **Mumbai (`ap-south-1`)** or **Singapore (`ap-southeast-1`)** region for Indian branches.
   - Enable Neon automated point-in-time recovery (PITR) backups.

2. **Backend (FastAPI on Render / Railway / Fly.io):**
   - Root directory: `backend`
   - Build command: `pip install -r requirements.txt`
   - Release command: `python -m alembic upgrade head`
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Required env vars:
     - `DATABASE_URL` (Neon pooled PostgreSQL connection string)
     - `SECRET_KEY` (generate a strong 32+ char random secret)
   - Health check path: `/api/health/ready`

3. **Frontend (React + Vite on Vercel / Netlify / Cloudflare Pages):**
   - Build command: `npm run build`
   - Output directory: `dist`
   - Proxy `/api/*` requests to your FastAPI backend URL.

---

## Optional Self-Hosted / On-Premise (With Docker)

If deploying on a local garage server (for example, alongside **MediaMTX** in `infra/mediamtx.yml` for local RTSP CCTV streams):

```bash
cd backend
docker build -t automotive-garage-os-api .
docker run -d -p 8000:8000 --env-file .env automotive-garage-os-api
```

---

## New Branch Onboarding Checklist

1. Sign in as **Super Admin** (`superadmin@garageos.in`).
2. Create the branch via `POST /api/branches`.
3. Provision Branch Admin, Service Advisors, Workshop Manager, Technicians, and Billing staff via `POST /api/users`.
4. Configure master service & labor rates via `POST /api/finance/catalog`.
5. Register branch CCTV cameras (optional) via `POST /api/cctv/cameras`.

## Live workspace connections

- In Camera Wall, provide a browser-accessible HLS playlist for each camera. For RTSP cameras, use a gateway to serve HLS over HTTPS. Allow the workspace origin to load the playlist and segments. Avoid embedding permanent credentials in stream URLs.
- Configure email on the backend with `SMTP_HOST`, `SMTP_PORT` (implicit TLS, default 465), `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. For Twilio, configure `TWILIO_SID`, `TWILIO_TOKEN` and the approved senders `SMS_FROM` and `WHATSAPP_FROM` in E.164 format without a channel prefix. Keep secrets out of Vite. Check consent and test with an authorized recipient. Provider acceptance does not confirm delivery.
- For passkeys, set `RP_ID` to the site hostname and `RP_ORIGIN` to its exact HTTPS origin. Local development uses `localhost` and `http://localhost:8443`. Each employee signs in and enrolls their own device under Attendance. The device controls which verification methods are available. Prepare offline verification while connected and keep the tab open. Reconnect within the ten-minute window for server verification.
- Billing records payments already received. Use the actual UTR or terminal receipt ID for each non-cash portion. The last selected method absorbs the balance.
