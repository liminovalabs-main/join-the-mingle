# Project Mingler Blueprint (`mingler.co.uk`)

> **Curated Social Experiences Platform — London, UK**  
> Custom full-stack web application built with Django REST Framework, Next.js 16 App Router, PostgreSQL 16, Redis 7, Celery 5.4, and Caddy.

[![Backend Tests](https://img.shields.io/badge/pytest-131%20passed%20(100%25)-brightgreen.svg)]()
[![Frontend Tests](https://img.shields.io/badge/vitest-133%20passed%20(100%25)-brightgreen.svg)]()
[![Next.js](https://img.shields.io/badge/Next.js-16.4-black.svg?logo=next.js&logoColor=white)]()
[![Django](https://img.shields.io/badge/Django-5.1-092E20.svg?logo=django&logoColor=white)]()
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1.svg?logo=postgresql&logoColor=white)]()
[![Redis](https://img.shields.io/badge/Redis-7.2-DC382D.svg?logo=redis&logoColor=white)]()
[![Celery](https://img.shields.io/badge/Celery-5.4-37814A.svg?logo=celery&logoColor=white)]()

---

## System Overview

Mingler is an experiential physical social networking platform connecting individuals in London with small-group activities (6–10 guests across dining, wine tastings, pottery workshops, and cultural evenings) followed by confidential double-blind mutual matching (*"Mingle Again"*). 

The platform operates as a containerized monorepo deploying to a dedicated Hostinger Ubuntu 24.04 LTS VPS with automated SSL management via Caddy, automated background task workers via Celery and Redis, direct merchant payments via Stripe Checkout with a transparent £2.00 platform booking fee, and a self-service 48-hour 100% refund policy.

```mermaid
flowchart TD
    Guest["Member Browser / Mobile"] --> Caddy["Caddy Reverse Proxy (Port 80/443 SSL)"]
    Caddy -->|/api/*, /admin/*, /health/| Django["Django 5.1 Gunicorn (Port 8000)"]
    Caddy -->|Static Assets /media/*| MediaVol["Shared Media Volume"]
    Caddy -->|/*| NextJS["Next.js 16 Frontend (Port 3000)"]
    
    Django --> Postgres[("PostgreSQL 16 Database")]
    Django --> Redis[("Redis 7 (Broker & Cache)")]
    Redis --> CeleryWorker["Celery Worker (Emails & iCal)"]
    Redis --> CeleryBeat["Celery Beat (Scheduled Tasks)"]
    
    Django --> Stripe["Stripe API (Direct Merchant Checkout & Refunds)"]
    CeleryWorker --> SMTP["Transactional Mailer (Resend / Hostinger SMTP)"]
```

---

## Local Interface & Invariants

- `Caddyfile`: Reverse proxy rules, automatic Let's Encrypt TLS certificates, 301 www-to-apex redirection (`www.mingler.co.uk` &rarr; `mingler.co.uk`), static file cache headers, and upstream proxy routing to `backend:8000` and `frontend:3000`.
- `compose.yaml`: Multi-container production composition defining network isolation, health check polling (`pg_isready`), and volume mounts across 7 services: `caddy`, `frontend`, `backend`, `celery_worker`, `celery_beat`, `db`, and `redis`.
- `PRODUCTION_DEPLOYMENT_DEVOPS_RUNBOOK.md`: Comprehensive step-by-step engineer runbook for zero-downtime Hostinger VPS provisioning and deployment.
- `BASE44_VS_MINGLER_INNOVATIONS_AND_BUSINESS_VALUE.md`: Comprehensive commercial and technical comparison documenting the transition from the legacy Base44 prototype to the production enterprise platform.

---

## Subdirectories & System Boundaries

- [backend](./backend/README.md): Headless REST API built with Django 5.1, DRF, Celery, and PostgreSQL.
  - [backend/apps](./backend/apps/README.md): Domain services including bookings, payments, mingles, venues, users, interactions, notifications, and administration.
- [frontend](./frontend/README.md): Next.js 16 App Router web application with Tailwind CSS, Radix UI, and Web Audio API synthesis.
  - [frontend/app](./frontend/app/README.md): App routes, experience pages, transparent checkout, and dashboards.
  - [frontend/components](./frontend/components/README.md): Reusable UI primitives, cards, celebration confetti, and attendee sections.
  - [frontend/context](./frontend/context/README.md): Authentication and session state providers.
  - [frontend/lib](./frontend/lib/README.md): Axios HTTP client, API wrappers, and utilities.
- [scripts](./scripts/README.md): Automated shell deployment (`deploy.sh`) and database backup rotation (`backup-db.sh`) scripts.
- [docs](./docs/README.md): Architectural specifications including the official Stripe merchant integration specification.

---

## Global Invariants

1. **Monetization & Transparency**: Every ticket reservation carries an explicit £2.00 flat platform booking fee itemized in the UI and transmitted as an independent Stripe line item:
   $$\text{Total Price} = (\text{Unit Price} \times \text{Places}) + \text{£2.00 Booking Fee}$$
2. **48-Hour Refund Policy**: Cancellations with $\ge 48$ hours notice before event start time trigger a 100% full refund via the Stripe Refund API and release reserved places back to the public pool. Cancellations inside 48 hours are non-refundable to protect partner venue operations.
3. **UK GDPR Private Data Isolation**: Dates of birth (`date_of_birth`) and member email addresses must never be exposed across public endpoints. All public attendee rosters must serialize through `PublicProfileSerializer`.
4. **Platonic Community Positioning**: The platform strictly avoids dating tropes; zero heart icons or "match" phrasing are allowed. All mutual connections use *"minglers connected !"* and overlapping circles branding.
5. **Concurrency Safety**: Ticket reservations must execute inside atomic database transactions utilizing PostgreSQL row-level locks (`select_for_update`) to prevent overbooking capped physical venues.
6. **Asynchronous Decoupling**: All email deliveries (OTPs, receipts, calendar invites) must run asynchronously via Celery worker queues, never in the HTTP request thread.

---

## Global Side Effects

- **Financial Transactions**: Collects customer funds directly into Mingle Ltd's Stripe merchant account in British Pounds (`GBP`), and issues programmatic refunds on valid cancellations.
- **Persistent Data**: Stores user profiles, venues, mingles, bookings, payments, and reviews in PostgreSQL 16.
- **Asynchronous Task Broker**: Utilizes Redis 7 for Celery task queuing and caching.
- **External Email Delivery**: Transmits transactional emails and calendar invites over SMTP via Resend / Hostinger.

---

## System Verification

Run all automated test suites to verify 100% regression freedom across the entire platform:

### Backend Verification (131 Passing Tests)
```bash
cd backend
USE_SQLITE=1 venv/bin/pytest tests/ -q
```

### Frontend Verification (133 Passing Tests)
```bash
cd frontend
npm test -- --run
```

### Production Frontend Build Verification
```bash
cd frontend
npm run build
```

---

## 🚀 Local Quick Start

```bash
# 1. Clone repository
git clone https://github.com/liminovalabs-main/join-the-mingle.git
cd join-the-mingle

# 2. Configure environment
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local

# 3. Start local Postgres and Redis
docker compose up -d db redis

# 4. Start backend
cd backend
source venv/bin/activate
pip install -r requirements/local.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:8000

# 5. Start frontend (in a separate terminal)
cd frontend
npm install
npm run dev
```

---

## 📄 License & Ownership
Proprietary & Confidential — **Mingle Ltd** (`mingler.co.uk`). All rights reserved.
