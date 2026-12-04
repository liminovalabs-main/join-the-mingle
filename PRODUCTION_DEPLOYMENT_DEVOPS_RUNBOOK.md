# Mingler Production Deployment & DevOps Runbook
**Step-by-Step Guide for Hostinger KVM 2 VPS (Ubuntu 24.04 LTS) + 123-reg Domain + Docker Compose + Caddy HTTPS + GitHub Actions CI/CD**

> **Who this guide is for:** You can follow this runbook from top to bottom on a brand-new Hostinger KVM 2 VPS to take Mingler from zero to a live, HTTPS-secured, auto-deploying, backed-up production platform. Every step explains **what to run** and **why it matters**.

---

## 1. Production Architecture Overview (7 Containers on 1 KVM 2 VPS)

Your **Hostinger KVM 2** (2 vCPU, 8 GB RAM, 100 GB NVMe SSD) comfortably runs all 7 production containers inside Docker Compose v2 — no Kubernetes complexity needed:

```
                              [ Public Internet ]
                                       │
                          TCP Ports 80 & 443 ONLY
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ Hostinger KVM 2 VPS (Ubuntu 24.04 LTS) — Host Firewall (UFW: 22, 80, 443)   │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ 1. Caddy 2 Reverse Proxy (Automatic Let's Encrypt HTTPS + 301 www)    │  │
│  └───────────────┬─────────────────────────────────────────┬─────────────┘  │
│                  │                                         │                │
│     /* (Site &   │                             /api/*      │                │
│     /admin/*)    │                             /django-admin/*              │
│                  ▼                             /health/    ▼                │
│  ┌───────────────────────────┐             ┌─────────────────────────────┐  │
│  │ 2. Next.js 16 Standalone  │             │ 3. Django 5.1 + Gunicorn    │  │
│  │ (Node 22 Alpine :3000)    │             │ (2 workers × 2 threads :8000)│ │
│  │ Consumer + /admin Console │             └──────────────┬──────────────┘  │
│  └───────────────────────────┘                            │                 │
│        [ Network: edge ]                                  │                 │
│                                     ┌─────────────────────┴──────────────┐  │
│                                     ▼                                    ▼  │
│                      ┌────────────────────────────┐   ┌──────────────────┐  │
│                      │ 4. Celery Worker (2 procs) │   │ 6. PostgreSQL 16 │  │
│                      │ 5. Celery Beat (Scheduler) │   │ (Persistent Vol) │  │
│                      └─────────────┬──────────────┘   └──────────────────┘  │
│                                    ▼                                        │
│                      ┌────────────────────────────┐   [ Network: data ]     │
│                      │ 7. Redis 7.2 (AOF Durable) │   (internal: true —     │
│                      │ Cache DB 0 / Broker DB 1   │    ZERO internet access)│
│                      └────────────────────────────┘                         │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Public URL Routing Map

| Public URL | Handled By | Purpose |
| :--- | :--- | :--- |
| `https://mingler.co.uk/` | **Next.js (`frontend:3000`)** | Consumer web platform |
| `https://mingler.co.uk/admin` | **Next.js (`frontend:3000`)** | Standalone Founder & Operator Admin Console |
| `https://mingler.co.uk/api/v1/` | **Django (`backend:8000`)** | REST API (Auth, Mingles, Bookings, Stripe, Admin) |
| `https://mingler.co.uk/django-admin/` | **Django (`backend:8000`)** | Raw Django superuser admin (isolated from `/admin`) |
| `https://mingler.co.uk/health/` | **Django (`backend:8000`)** | Liveness & DB/Redis readiness health probe |
| `https://www.mingler.co.uk/*` | **Caddy** | Permanent `301` redirect to `https://mingler.co.uk/*` |

**Why this architecture?**
- **Zero CORS headaches:** Serving Next.js and Django on the exact same domain (`mingler.co.uk`) keeps cookies, CSRF, and API calls fast and simple.
- **Database & Redis are unreachable from the internet:** Only Caddy binds to host ports `80` and `443`. PostgreSQL (`5432`) and Redis (`6379`) live inside a Docker `internal: true` network.
- **Durable Redis AOF:** Because Mingler runs **Celery** for 24-hour invitation hold expiries, booking emails, SMS alerts, and referral reward minting, Redis runs with `--appendonly yes` so queued tasks survive restarts.

---

## 2. Phase 1 — Connect Your 123-reg Domain to Hostinger KVM 2

> **Why do DNS first?** Caddy automatically requests free Let's Encrypt SSL/TLS certificates the moment it starts. Let's Encrypt checks your domain over port 80; if DNS is already pointing to your Hostinger VPS IPv4 address, HTTPS works on the very first boot.

1. Log in to **Hostinger hPanel** → **VPS** → select your **KVM 2** server → copy its **Public IPv4 Address** (e.g. `185.x.x.x`).
2. Log in to **123-reg** (`https://www.123-reg.co.uk/`) → **Control Panel** → **Manage Domains** → select your domain (`mingler.co.uk`) → **Manage DNS** → **Advanced DNS**.
3. Add or update these two records:

| Type | Hostname | Destination / Value | TTL | Why |
| :--- | :--- | :--- | :--- | :--- |
| **A** | `@` | `YOUR_HOSTINGER_VPS_IPV4` | `300` (5 min) | Points the root domain (`mingler.co.uk`) to your Hostinger VPS. |
| **CNAME** | `www` | `mingler.co.uk.` *(or `mingler.co.uk`)* | `300` (5 min) | Points `www.mingler.co.uk` to your apex domain so Caddy can 301-redirect it. |

4. **Important 123-reg cleanup checks:**
   - **Remove** any default 123-reg parking `A` records for `@` or `www`.
   - **Remove** any stale `AAAA` (IPv6) records unless you explicitly configure IPv6 on Hostinger (stale `AAAA` records are the #1 cause of Let's Encrypt HTTPS failures!).
   - **Do NOT delete** existing email records (`MX`, `TXT` SPF/DKIM/DMARC).
5. Verify DNS propagation from your local computer:

```bash
dig +short mingler.co.uk
dig +short www.mingler.co.uk
```
*Wait until both return your Hostinger VPS IPv4 address (usually 5–15 minutes).*

---

## 3. Phase 2 — Provision & Harden Hostinger KVM 2 (Ubuntu 24.04 LTS)

> **Why harden before deploying?** Every public VPS on the internet receives automated SSH brute-force scans within minutes of booting. Creating a non-root `deploy` user, enabling SSH key login, adding swap memory, and locking down UFW protects your server and prevents Next.js builds from running out of RAM.

### Step 2.1 — Initial SSH Login & System Update
From your local terminal:
```bash
ssh root@YOUR_HOSTINGER_VPS_IPV4
```
Update Ubuntu packages, set timezone to UTC (prevents DST bugs in logs/cron), and install core utilities:
```bash
apt update && apt upgrade -y
timedatectl set-timezone UTC
apt install -y curl wget git ufw fail2ban htop jq ca-certificates gnupg dnsutils
```

### Step 2.2 — Add 4 GB Swap File (Recommended for KVM 2)
> **Why?** Building Next.js 16 (Turbopack) + TypeScript while PostgreSQL and Django are running can briefly spike RAM. A 4 GB NVMe swap file acts as a safety cushion so builds never OOM-crash.

```bash
fallocate -l 4G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
free -h
```

### Step 2.3 — Create a Dedicated Non-Root `deploy` User & SSH Key
> **Why?** Never run daily deployments or GitHub Actions as `root`. A dedicated `deploy` user limits blast radius and keeps audit trails clean.

On the VPS:
```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
```
On your **local machine**, if you don't have an SSH key yet, generate one (`ssh-keygen -t ed25519`), then copy your public key (`cat ~/.ssh/id_ed25519.pub`) and paste it into `/home/deploy/.ssh/authorized_keys` on the VPS:
```bash
# On the VPS:
nano /home/deploy/.ssh/authorized_keys
# Paste your local public key, save (Ctrl+O, Enter, Ctrl+X)
chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
```
**Test logging in as `deploy` in a SECOND terminal window before disabling password/root login:**
```bash
ssh deploy@YOUR_HOSTINGER_VPS_IPV4
```
Once confirmed working, harden SSH on the VPS:
```bash
sudo sed -i 's/^#*PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sudo sed -i 's/^#*PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo systemctl reload ssh
```

### Step 2.4 — Configure Host Firewall (UFW)
> **Why?** Default-deny inbound traffic so ONLY SSH (`22`), HTTP (`80`), and HTTPS (`443`) are reachable. Because `compose.yaml` does NOT publish ports `3000`, `8000`, `5432`, or `6379` to the host, Docker cannot bypass UFW.

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp comment 'SSH Admin'
sudo ufw allow 80/tcp comment 'Caddy HTTP / ACME'
sudo ufw allow 443/tcp comment 'Caddy HTTPS'
sudo ufw --force enable
sudo ufw status verbose
```
*(Also enable Hostinger hPanel's built-in VPS Firewall with the same 3 inbound rules: TCP 22, 80, 443.)*

### Step 2.5 — Install Official Docker Engine & Docker Compose v2
> **Why?** Ubuntu's default `docker.io` package is outdated. Docker's official repository gives you modern Compose v2 (`docker compose`) and security patches.

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
sudo usermod -aG docker deploy
# Log out and back in as 'deploy' so the docker group takes effect:
exit
```
Reconnect as `deploy` and verify:
```bash
ssh deploy@YOUR_HOSTINGER_VPS_IPV4
docker --version
docker compose version
```

---

## 4. Phase 3 — Clone the Repository & Configure Production Secrets

### Step 3.1 — Clone into `/opt/mingler`
> **Why `/opt/mingler`?** Standard Linux convention for self-hosted production applications, matching our `deploy.sh`, `backup-db.sh`, and GitHub Actions workflow paths.

```bash
sudo mkdir -p /opt/mingler /var/backups/mingler
sudo chown -R deploy:deploy /opt/mingler /var/backups/mingler
cd /opt
git clone https://github.com/liminovalabs-main/join-the-mingle.git mingler
cd /opt/mingler
```
*(If the GitHub repo is private, create a read-only GitHub Deploy Key on the VPS with `ssh-keygen -t ed25519 -f ~/.ssh/github_deploy`, add `~/.ssh/github_deploy.pub` in GitHub Repo → Settings → Deploy Keys, and clone via SSH `git@github.com:...`.)*

### Step 3.2 — Generate Strong Secrets & Create `.env.production`
> **Why?** Never reuse development passwords or commit `.env.production` to Git. Generate unique, cryptographically random secrets directly on the server.

Generate two fresh secrets right inside your VPS terminal:
```bash
python3 -c 'import secrets; print("DJANGO_SECRET_KEY=" + secrets.token_urlsafe(48))'
python3 -c 'import secrets; print("POSTGRES_PASSWORD=" + secrets.token_urlsafe(32))'
```
Copy the template and fill in your live values:
```bash
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```
Fill in:
- `DOMAIN=mingler.co.uk` and `WWW_DOMAIN=www.mingler.co.uk` and `ADMIN_EMAIL=hello@mingler.co.uk`
- Your generated `DJANGO_SECRET_KEY` and `POSTGRES_PASSWORD` (update `DATABASE_URL` with the same password!)
- Live **Stripe** keys (`STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_IDENTITY_WEBHOOK_SECRET`)
- Live **Twilio** keys (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_FROM_NUMBER`)
- Live **SMTP / Resend** email credentials (`EMAIL_HOST`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`)
- Live **Google / Apple OAuth** credentials

Verify permissions are locked down (`-rw-------`):
```bash
ls -la .env.production
```

---

## 5. Phase 4 — First Production Launch & Verification

### Step 4.1 — Run the Automated Deployment Script
```bash
cd /opt/mingler
chmod +x scripts/deploy.sh scripts/backup-db.sh
bash scripts/deploy.sh
```
**What `scripts/deploy.sh` does automatically (in safe order):**
1. Pulls the latest `origin/main` commit and records its SHA.
2. Validates `compose.yaml` against `.env.production` (`docker compose config --quiet`).
3. Starts `db` (PostgreSQL 16) and `redis` (Redis 7.2 AOF) and waits for `pg_isready`.
4. Takes a pre-migration database backup (on subsequent deploys).
5. Builds the multi-stage `backend` (Python 3.12 + Gunicorn) and `frontend` (Node 22 + Next.js 16 standalone) images.
6. Runs `python manage.py migrate --noinput`, `collectstatic --noinput`, and `check --deploy`.
7. Launches all 7 containers (`caddy`, `frontend`, `backend`, `celery-worker`, `celery-beat`, `db`, `redis`).
8. Verifies both the internal health endpoint and `https://mingler.co.uk/health/`, then prunes old dangling Docker images.

### Step 4.2 — Create Your Founder Admin Account
Once the containers are up, create the live Founder Admin account:
```bash
cd /opt/mingler
docker compose --env-file .env.production -f compose.yaml exec backend python manage.py createsuperuser
```
*(Ensure the user's `role` is `'admin'` — `createsuperuser` sets `role='admin'`, `is_staff=True`, `is_superuser=True`, and `is_email_verified=True`.)*

### Step 4.3 — Verify Live HTTPS, API & Standalone Admin Console
```bash
docker compose --env-file .env.production -f compose.yaml ps
curl -I https://mingler.co.uk
curl -I https://www.mingler.co.uk   # Expect HTTP 301 -> https://mingler.co.uk/
curl -fsS https://mingler.co.uk/health/
```
Then open in your browser:
- `https://mingler.co.uk` — Consumer homepage loads over valid HTTPS padlock.
- `https://mingler.co.uk/admin/login` — Sign in with your Founder Admin credentials and confirm automatic redirect to the standalone `/admin` console.
- `https://mingler.co.uk/django-admin/` — Confirm raw Django Admin is accessible separately.

---

## 6. Phase 5 — Configure GitHub Actions CI/CD (Auto-Test & Safe Deploy)

> **Why CI/CD?** You will iterate rapidly after launch. With `.github/workflows/ci.yml` and `.github/workflows/deploy.yml`, every push or PR runs **164+ backend tests against real PostgreSQL 16 + Redis 7.2**, **141+ frontend Vitest tests + TypeScript + Next.js production build**, and **Docker Compose validation**. Only green `main` builds deploy to your Hostinger KVM 2 over SSH.

### Step 5.1 — Create a Dedicated CI/CD SSH Key on the VPS
```bash
# On the VPS as 'deploy':
ssh-keygen -t ed25519 -f ~/.ssh/github_actions_deploy -N "" -C "github-actions-mingler"
cat ~/.ssh/github_actions_deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```
Print the private key (to paste into GitHub Secrets) and the VPS host fingerprint:
```bash
cat ~/.ssh/github_actions_deploy
ssh-keyscan -H YOUR_HOSTINGER_VPS_IPV4
```

### Step 5.2 — Add GitHub Environment & Secrets
1. Go to your GitHub Repository → **Settings** → **Environments** → click **New environment** → name it `production`.
   - *(Optional but recommended)* Enable **Required reviewers** if you want a 1-click manual approval before each production deploy.
2. Under **Environment secrets** (or Repository **Secrets and variables → Actions**), add:

| Secret Name | Value | Why |
| :--- | :--- | :--- |
| `VPS_HOST` | `YOUR_HOSTINGER_VPS_IPV4` | Target Hostinger KVM 2 IP address |
| `VPS_USER` | `deploy` | Non-root deployment user |
| `VPS_SSH_KEY` | Full contents of `~/.ssh/github_actions_deploy` | Authenticates GitHub Actions over SSH |
| `VPS_KNOWN_HOSTS` | Output of `ssh-keyscan -H YOUR_VPS_IP` | Prevents SSH MITM attacks (`StrictHostKeyChecking=yes`) |

3. *(Optional)* Under **Variables**, add `PUBLIC_DOMAIN` = `mingler.co.uk` (defaults to `mingler.co.uk`).
4. **Protect `main` branch:** GitHub Repo → **Settings** → **Branches** → **Add branch protection rule** for `main` → require status checks (`Backend Pytest`, `Frontend Typecheck, Vitest & Next.js Build`, `Validate Docker Compose Manifest`).

### Step 5.3 — How Future Releases Work
- **Automatic:** Merge a reviewed PR into `main` → CI runs all tests → once green, `Deploy to Hostinger VPS` automatically SSHs in, runs `scripts/deploy.sh`, and verifies `https://mingler.co.uk/health/`.
- **Manual:** Go to GitHub → **Actions** → **Deploy to Hostinger VPS** → **Run workflow**.

---

## 7. Phase 6 — Automated Nightly Backups & Mandatory Restore Drill

> **Why?** A backup that lives only on the VPS can be lost if the VPS fails, and a backup you have never tested restoring is an assumption, not a recovery plan.

### Step 6.1 — Schedule Nightly Backups (3:00 AM UTC)
```bash
(crontab -l 2>/dev/null; echo "0 3 * * * /opt/mingler/scripts/backup-db.sh >> /var/log/mingler_backup.log 2>&1") | crontab -
crontab -l
```
Run a test backup immediately:
```bash
/opt/mingler/scripts/backup-db.sh
ls -lh /var/backups/mingler/
```
*(Creates a compressed PostgreSQL custom-format `.dump` file with `chmod 600` and 14-day local rotation.)*

### Step 6.2 — Off-Server Backups (Cloudflare R2 / S3 via `rclone`)
Install `rclone` (`sudo apt install -y rclone`), configure an encrypted remote (e.g. `r2:mingler-db-backups`), and add `BACKUP_RCLONE_REMOTE=r2:mingler-db-backups` to `.env.production`. `scripts/backup-db.sh` will automatically copy every nightly dump off-server.

### Step 6.3 — Restore Drill Procedure (Test Before Launch!)
```bash
cd /opt/mingler
# Restore into a temporary verification database (NEVER overwrite prod during a drill):
docker compose --env-file .env.production -f compose.yaml exec -T db \
  sh -c 'createdb -U "$POSTGRES_USER" mingler_restore_test'
docker compose --env-file .env.production -f compose.yaml exec -T db \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d mingler_restore_test --no-owner' \
  < /var/backups/mingler/mingler_db_YYYYMMDDTHHMMSSZ.dump
# Verify row counts, then drop the test DB:
docker compose --env-file .env.production -f compose.yaml exec -T db \
  sh -c 'dropdb -U "$POSTGRES_USER" mingler_restore_test'
```

---

## 8. Day-2 Operations, Rollback & Troubleshooting

### Useful Daily Commands
```bash
cd /opt/mingler
# Container health & status
docker compose --env-file .env.production -f compose.yaml ps
# Live logs
docker compose --env-file .env.production -f compose.yaml logs -f --tail=100 backend frontend caddy
# Resource usage (RAM/CPU/Disk)
docker stats --no-stream && df -h && free -h
# Zero-downtime Caddyfile reload
docker compose --env-file .env.production -f compose.yaml exec caddy caddy reload --config /etc/caddy/Caddyfile
```

### Safe Rollback Procedure
If a release introduces a bug:
```bash
cd /opt/mingler
git log -n 5 --oneline
git checkout <LAST_KNOWN_GOOD_SHA>
docker compose --env-file .env.production -f compose.yaml build backend frontend
docker compose --env-file .env.production -f compose.yaml up -d --remove-orphans
```
*(Note: Rolling back code does not undo database migrations. Prefer additive schema migrations and keep a pre-migration backup.)*

### Common Symptoms & First Checks

| Symptom | Likely Cause & First Check |
| :--- | :--- |
| **502 Bad Gateway** | Check `docker compose ... ps` and `logs backend frontend`. Ensure both containers are `healthy`. |
| **HTTPS / SSL fails** | Check `dig +short mingler.co.uk`, UFW ports 80/443, stale `AAAA` records on 123-reg, and `logs caddy`. |
| **Django `400 Bad Request`** | Verify `DJANGO_ALLOWED_HOSTS` includes `mingler.co.uk,www.mingler.co.uk,backend`. |
| **CSRF Verification Failed** | Verify `CSRF_TRUSTED_ORIGINS=https://mingler.co.uk,https://www.mingler.co.uk`. |
| **Stripe Webhooks Failing** | Confirm Stripe Dashboard webhook endpoint is `https://mingler.co.uk/api/v1/payments/webhook/` and `STRIPE_WEBHOOK_SECRET` matches `.env.production`. |
| **Disk Space Low** | Run `docker system df` and `docker builder prune -f` (never prune named volumes!). |

---

## 9. Production Launch Checklist (Go-Live Gate)

- [ ] Backend `pytest` (`164+` tests) and Frontend `vitest` (`141+` tests) + `next build` pass in GitHub Actions CI.
- [ ] `DJANGO_DEBUG=False`, unique `DJANGO_SECRET_KEY`, and strict `DJANGO_ALLOWED_HOSTS` set in `.env.production` (`chmod 600`).
- [ ] Non-root `deploy` user, SSH key auth, root/password SSH disabled, and UFW (`22, 80, 443`) + Hostinger Firewall enabled.
- [ ] PostgreSQL (`5432`) and Redis (`6379`) are NOT published to the host (confirmed via `docker compose ... ps`).
- [ ] 123-reg `A` (`@`) and `CNAME` (`www`) resolve to Hostinger KVM 2 IPv4, with no stale `AAAA` records.
- [ ] `https://mingler.co.uk`, `https://www.mingler.co.uk` (301 redirect), `/health/`, `/admin/login`, and `/django-admin/` verified live over HTTPS.
- [ ] Stripe live webhook, Twilio SMS Verify, and SMTP transactional emails tested end-to-end.
- [ ] Nightly `backup-db.sh` cron scheduled, off-server backup configured, and a test restore verified.
- [ ] GitHub Actions `production` environment secrets (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`) configured and tested via a `workflow_dispatch` deploy.
- [ ] External uptime monitor (e.g., UptimeRobot / Better Stack) watching `https://mingler.co.uk/health/` every 5 minutes.
