# VPS move: security checklist and cutover plan (South African server)

Written 2026-12-07 with the security audit. The audit report itself is kept
out of the repository on purpose (it is git-ignored); ask the founder for it.
Extended 2026-12-18 with the move itself: what runs on the server, files,
deploys, and the cutover day in order (the plan below and sections 7 to 9).

This is the ONE document for the move. `AWS_MIGRATION_RUNBOOK.md` and
`AWS_EC2_DOCKER_POSTGRES_GUIDE.md` were written for an earlier AWS plan and
are superseded by this file.

On Vercel, the platform did a lot of security work without being asked: it
terminated TLS, overwrote the client-address headers, ran the scheduled jobs,
isolated each request and patched the operating system. On a VPS every one of
those becomes your job. This list is the complete set. Do not go live until
every box in sections 1 to 8 is ticked.

## The plan (2026-12-18)

**One server in South Africa runs everything** for now:

| Piece | Today | On the VPS |
|---|---|---|
| App | Vercel | `next start` on `127.0.0.1:3000`, behind nginx, one process |
| Database | Neon, `us-east-1` (Postgres 17) | Postgres 17 on the same server, localhost only |
| Files (photos, CVs, documents) | AWS S3 bucket in `af-south-1` | An S3-compatible store on the same server, at `files.sebenzasa.com` (section 7) |
| Scheduled jobs (26) | Vercel Cron | System crontab (section 6) |
| Build | Vercel | GitHub Actions, never on the server (section 8) |
| Backups | Neon and AWS | Copied nightly to the existing `af-south-1` S3 bucket (sections 3 and 7) |

- **Server:** 2 vCores, 4 GB RAM, 100 GB disk, Ubuntu 24.04 LTS. The
  provider upgrades in place (pay, restart), so start here and upgrade only
  when the server shows it needs it.
- **Next year:** files move to a second VPS. Because the app reaches the
  file store by its public name (`files.sebenzasa.com`), that move is a
  file copy plus a DNS change. No app setting changes.
- **No code changes are needed.** `DATABASE_DRIVER=postgres-js` switches the
  database driver (`db/client.ts`), and the file store is set on
  /admin/integrations.
- **Size today** (read 2026-12-18): database 28 MB, one extension
  (`pg_trgm`). Bucket size not measured yet; measure it at the rehearsal.

**Order:** sections 1 to 8 before the move (they can be done days ahead),
section 9 on the day, section 10 after.

## 1. Before the server exists

- [x] The GitHub repository is private (confirmed 2026-12-07). Keep it that way.
- [ ] Generate NEW values for every secret. Never copy the Vercel ones across:
  - [ ] `BETTER_AUTH_SECRET`: **do NOT simply replace it.** Besides signing sessions, it encrypts every authenticator-app secret and backup code. A new value leaves every account with two-factor unable to sign in: the code check fails before it compares the code, and the screen says "That code didn't match" (found 2026-12-18 on the admin account). To rotate, keep `BETTER_AUTH_SECRET` at the OLD value and add `BETTER_AUTH_SECRETS=1:<new value from openssl rand -base64 48>` (Better Auth 1.7). New sessions and new enrolments use the new key; existing two-factor secrets still decrypt with the old one. Everyone is signed out once, which is fine.
  - [ ] `CRON_SECRET`: `openssl rand -base64 48`.
  - [ ] `SEBENZA_INVITE_SIGNING_SECRET`: `openssl rand -base64 48` (pending invitation links stop working; resend them).
  - [ ] Database password, SMTP / Resend key, S3 access key: new ones, old ones revoked at the provider.
  - [ ] `SEBENZA_ENCRYPTION_KEY`: **keep the existing value.** It decrypts ID numbers, phone numbers and the integration credentials already in the database. Rotating it without a re-encryption pass destroys that data. Move it over a secure channel, never by email or chat.
- [ ] Keep the secrets in a password manager, not in a file on a laptop.

## 2. The server itself

- [ ] Ubuntu LTS (or Debian stable), fully updated, `unattended-upgrades` on for security patches.
- [ ] SSH: key login only (`PasswordAuthentication no`), `PermitRootLogin no`, one named sudo user.
- [ ] Firewall (`ufw`): allow 22, 80, 443 inbound. Nothing else.
- [ ] `fail2ban` on SSH.
- [ ] Server clock on UTC with NTP (two-factor codes and the job schedules depend on it).
- [ ] A dedicated unprivileged user (`sebenza`) runs the app. Never root.
- [ ] A 4 GB swap file with `vm.swappiness=10`. A safety net on a 4 GB server, not a substitute for building elsewhere.
- [ ] Node.js 24 LTS (the version the project is developed and tested on).

## 3. The database

- [ ] Postgres **17** (production on Neon is 17; the dump and restore tools must be 17 or newer). The PGDG apt package is the simplest on one server: it listens on localhost by default and puts `pg_dump` 17 on the host.
- [ ] Postgres listens on localhost only. If it runs in Docker, publish it as `127.0.0.1:5432:5432`, never `5432:5432`: Docker opens published ports straight through `ufw`, so a plain `-p 5432:5432` puts the database on the internet even with the firewall on. (`docs/AWS_EC2_DOCKER_POSTGRES_GUIDE.md` was written for the old split layout and now carries a warning at the top; do not follow its networking steps.)
- [ ] The app connects as its own database role, not `postgres`, with rights on its own database only: `createuser sebenza_app` then `createdb -O sebenza_app sebenza`. Owning the database lets the restore create `pg_trgm` (a trusted extension) without superuser rights.
- [ ] Memory capped for a 4 GB server that also runs the app and the file store: `shared_buffers = 512MB`, `effective_cache_size = 1536MB`, `work_mem = 8MB`, `maintenance_work_mem = 128MB`, `max_connections = 50`.
- [ ] Verify from OUTSIDE the server: `nc -vz <server-ip> 5432` must fail.
- [ ] Nightly `pg_dump`, encrypted (`age` or `gpg`), copied off the server (the af-south-1 S3 bucket is fine). Keep 30 days.
- [ ] Restore one backup onto a scratch database and open the app against it. An untested backup is not a backup.
- [ ] Disk encryption at rest if the provider offers it.

## 4. The reverse proxy (nginx)

The app trusts ONE header for the visitor's address, and every rate limit
depends on it. nginx must overwrite it, not pass the visitor's version on.

```nginx
# /etc/nginx/conf.d/sebenza-limits.conf
limit_req_zone $binary_remote_addr zone=sebenza_auth:10m rate=30r/m;
limit_req_zone $binary_remote_addr zone=sebenza_all:10m  rate=20r/s;

# /etc/nginx/sites-available/sebenza
server {
    listen 443 ssl http2;
    server_name www.sebenzasa.com;

    ssl_certificate     /etc/letsencrypt/live/www.sebenzasa.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.sebenzasa.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    server_tokens off;
    client_max_body_size 12m;          # largest upload is 10 MB

    location / {
        limit_req zone=sebenza_all burst=60 nodelay;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;   # OVERWRITES the client's value
        proxy_set_header X-Forwarded-For   $remote_addr;   # not $proxy_add_x_forwarded_for
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host  $host;
    }

    # Tighter ceiling on the pages that take a password.
    location ~ ^/(?:(?:en|zu|xh|af)/)?(?:sign-in|sign-up|verify-2fa|forgot-password|reset-password) {
        limit_req zone=sebenza_auth burst=20 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host  $host;
    }
}

server {                                # plain http: both names go to https
    listen 80;
    server_name sebenzasa.com www.sebenzasa.com;
    return 301 https://www.sebenzasa.com$request_uri;
}

server {                                # https on the bare domain goes to www
    listen 443 ssl http2;
    server_name sebenzasa.com;

    # The certificate must cover BOTH names (certbot -d www.sebenzasa.com -d sebenzasa.com).
    ssl_certificate     /etc/letsencrypt/live/www.sebenzasa.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.sebenzasa.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # The app sets this header on its own pages. The bare-domain redirect
    # never reaches the app, so nginx must send it here, or browsers are
    # not told to use HTTPS for sebenzasa.com and its subdomains.
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    return 301 https://www.sebenzasa.com$request_uri;
}
```

- [ ] The config above (or its equivalent) is live, with a Let's Encrypt certificate that auto-renews.
- [ ] The app listens on `127.0.0.1:3000` only (`next start -H 127.0.0.1`). From outside, `curl http://<server-ip>:3000` must fail.
- [ ] If Cloudflare (or any CDN) is put in front: set `SEBENZA_CLIENT_IP_HEADER=cf-connecting-ip` and firewall ports 80/443 to the CDN's address ranges only. Otherwise leave that variable unset.
- [ ] `curl -sI https://sebenzasa.com | grep -i strict-transport` shows `includeSubDomains`.
- [ ] `curl -s https://www.sebenzasa.com/.well-known/security.txt` returns the contact address.
- [ ] Proof it works: sign in to `/admin/security`. The address beside your own admin session must be YOUR public address, not `127.0.0.1` and not the server's.

## 5. The app

- [ ] `NODE_ENV=production`, `BETTER_AUTH_URL=https://www.sebenzasa.com`, `NEXT_PUBLIC_APP_ORIGIN=https://www.sebenzasa.com`.
- [ ] `DATABASE_DRIVER=postgres-js` and `DATABASE_URL=postgres://sebenza_app:<password>@127.0.0.1:5432/sebenza`. Without the driver variable the app tries Neon's WebSocket driver and cannot reach a plain Postgres.
- [ ] `SEBENZA_E2E_HTTP` is NOT set (the app now refuses to start if it is, on any non-localhost URL).
- [ ] Environment file readable only by the app user (`chmod 600`, owner `sebenza`).
- [ ] Rate-limit counts live in the database (`rate_limit_hits`, migration 0086) in production, so the limits hold across processes and restarts. Leave `SEBENZA_RATE_LIMIT_STORE` unset. Still start with ONE app process: the library's own limiter on the few remaining `/api/auth/*` endpoints is per process.
- [ ] `SEBENZA_ALLOW_PRIVATE_OUTBOUND` is NOT set, unless you deliberately run a self-hosted model or S3-compatible store on the private network. Without it the server refuses admin-typed endpoints that point at internal addresses. The file store in section 7 is reached by its public name, so it does not need this.
- [ ] Run under `systemd` (or Docker with `restart: unless-stopped`) so a crash restarts it.
- [ ] `EMAIL_TRANSPORT` is not `console`, or an email integration is enabled on `/admin/integrations`. With the console transport, password-reset links are written to the server log.
- [ ] Never build on the server and never copy `node_modules` from a Windows machine. Section 8 says how the build reaches the server.

## 6. Scheduled jobs

On Vercel, `vercel.json` ran the scheduled jobs (26 of them). On the VPS nothing runs them unless a
crontab does. One of them hard-deletes erased accounts, which is a POPIA duty.

- [ ] `/etc/sebenza/cron.env` exists, mode 600, containing `CRON_SECRET=...`.
- [ ] `node scripts/print-crontab.mjs http://127.0.0.1:3000 | sudo tee /etc/cron.d/sebenza` (install it on the cutover day, section 9, not before: jobs on a rehearsal copy would email real people).
- [ ] Next morning: `/admin/security`, section "Scheduled jobs", shows every job "On time".
- [ ] One of the jobs (`security-digest`, 05:30 UTC) emails every admin account on days with something to act on. Make sure the admin accounts use mailboxes somebody reads.

## 7. Files on the same server

Photos, CVs and documents move from the AWS bucket to an S3-compatible
store on the server. The app only speaks the S3 API, so any such store
works. MinIO is the usual choice; its community edition changed how it is
distributed during 2025, so check its current terms before installing.
Garage is a lighter alternative.

**Why it needs its own public name.** Downloads are presigned links that
the visitor's browser opens, so the store must be reachable over HTTPS
from outside. `files.sebenzasa.com` points at the same server and nginx
passes it to the store on localhost. The app also uploads through that
name; the outbound check sees a public address, so
`SEBENZA_ALLOW_PRIVATE_OUTBOUND` stays unset. Uploads are sent by the
server (not the browser) and photos are shown as presigned links, which the
page's security policy already allows (checked 2026-12-18), so no code or
policy changes.

- [ ] The store listens on `127.0.0.1` only (API on 9000; its web console, if any, on 9001 and reached through an SSH tunnel, never published).
- [ ] Its region is set to `af-south-1` (MinIO: `MINIO_SITE_REGION=af-south-1`), so it matches the region the app signs with.
- [ ] One private bucket with the SAME name as the AWS one (the name shown on /admin/integrations; the default is `sebenza-private`). No anonymous access.
- [ ] An access key for the app limited to that bucket (read, write, delete, list). The store's own admin login stays in the password manager.
- [ ] nginx `server` block for `files.sebenzasa.com`: TLS, `client_max_body_size 12m`, `proxy_pass http://127.0.0.1:9000`, and `proxy_set_header Host $host` (the presigned signature covers the host name; changing it breaks every link).
- [ ] DNS: `files.sebenzasa.com` A record to the server.
- [ ] Nightly copy of the bucket to the existing AWS bucket in `af-south-1` (`mc mirror` or `rclone sync`). Keep that AWS bucket after the move: with everything on one server, a dead disk takes the app, the database and every file together, and this is the copy that survives it.
- [ ] Next year, moving files to a second server: copy the bucket, point `files.sebenzasa.com` at the new server. Nothing changes in the app.

## 8. Deploys (the build never runs on the server)

`npm run build` (four languages times every route) is expected to peak at
2 to 3 GB of memory. On a 4 GB server that competes with the live site and
the database, and a build that runs out of memory can take the site down.
So GitHub Actions builds, and the server only receives the result.

- [ ] `.github/workflows/deploy.yml` (not written yet; write it once the server exists): on push to `main`, `npm ci`, `npm run build`, then copy the checkout (without `.git` and `node_modules`) plus `.next` to `/srv/sebenza/releases/<commit>` on the server.
- [ ] The build gets `NEXT_PUBLIC_APP_ORIGIN` from the workflow's settings: `NEXT_PUBLIC_*` values are written into the build, not read at run time.
- [ ] On the server, in the new release folder: `npm ci` (light on memory; it installs `sharp`'s Linux binary for that machine, which is why `node_modules` is never copied), `npm run db:migrate` (migrations only add, so the old code keeps running on the new schema), point `/srv/sebenza/current` at the release, `systemctl restart sebenza`. A few seconds of downtime per deploy.
- [ ] A deploy-only SSH key, stored as a GitHub secret, that can write releases and restart the service, nothing else (a `sudoers` line for `systemctl restart sebenza` only).
- [ ] Keep the last three releases. Rollback = point `current` at the previous release and restart.
- [ ] Fallback if Actions is unavailable: build on the server at a quiet hour with the swap file on, and expect the site to be slow while it runs.

## 9. Cutover day

The database is 28 MB, so the copy itself takes minutes. Most of the day
is checking. Pick a quiet evening; the scheduled jobs run between 02:00
and 08:30 UTC, so an evening window avoids them.

**A few days before**

- [ ] Sections 1 to 8 done, the app deployed to the server, `EMAIL_TRANSPORT=console` for now (a rehearsal copy holds real people's addresses), no crontab yet.
- [ ] Certificates for `www.sebenzasa.com`, `sebenzasa.com` and `files.sebenzasa.com` issued BEFORE DNS moves, with a DNS TXT challenge (`certbot certonly --manual --preferred-challenges dns -d ...`), so HTTPS works the moment DNS switches. After the move, re-issue with the nginx plugin so renewals are automatic.
- [ ] **Rehearsal**: dump Neon to the server (commands below), restore, copy the files, then on YOUR laptop only add a hosts-file line pointing `www.sebenzasa.com` and `files.sebenzasa.com` at the server. Sign in as admin, switch storage to the new store (Save, Test, Enable on /admin/integrations), open a profile photo, download a CV, run one job by hand with the cron secret. Note the bucket size and how long the copy took. Remove the hosts line afterwards.
- [ ] Lower the DNS TTL for `sebenzasa.com` and `www` to 300 seconds at least a day before.

**On the day, in order**

1. [ ] **Freeze writes on Neon.** There is no maintenance switch in the app (the old runbook's `MAINTENANCE_MODE` hook does not exist). Make the database read-only instead, so the site stays readable and anything that saves fails:
   ```sql
   ALTER DATABASE <neon database name> SET default_transaction_read_only = on;
   SELECT pg_terminate_backend(pid) FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid();
   ```
2. [ ] **Dump from the server, not a laptop** (no copy of personal data on a laptop):
   ```bash
   pg_dump "$NEON_URL" --format=custom --no-owner --no-privileges --file=/var/backups/sebenza/cutover.dump
   pg_restore --clean --if-exists --no-owner --no-privileges \
     --dbname="postgres://sebenza_app:<password>@127.0.0.1:5432/sebenza" /var/backups/sebenza/cutover.dump
   npm run db:migrate      # in /srv/sebenza/current: must apply nothing
   ```
   If `db:migrate` wants to apply anything, stop: `npx tsx scripts/diagnose-migrations.mts` explains why.
3. [ ] **Compare counts** on both databases; every number must match:
   ```sql
   SELECT 'app_user' t, count(*) FROM app_user UNION ALL
   SELECT 'profiles', count(*) FROM profiles UNION ALL
   SELECT 'organizations', count(*) FROM organizations UNION ALL
   SELECT 'vacancies', count(*) FROM vacancies UNION ALL
   SELECT 'audit_log', count(*) FROM audit_log;
   ```
4. [ ] **Final file copy** from the AWS bucket to the new store (only what changed since the rehearsal), then compare object counts and total size on both.
5. [ ] **Start the app** and, through the hosts-file line on your laptop, switch storage to the new store on /admin/integrations (the restored database still points at AWS until you do). Do this BEFORE DNS moves, so no upload lands in the old bucket after the final copy.
6. [ ] **Switch DNS**: `sebenzasa.com`, `www` and `files` to the server. Remove the hosts-file line.
7. [ ] Set the real `EMAIL_TRANSPORT`, restart, and install the crontab (section 6).
8. [ ] **Check**: sign up a new test account end to end (the confirmation email arrives), upload a photo (its link starts with `https://files.sebenzasa.com`), sign in as admin, `/admin/security` shows your own address, and the section 4 `curl` checks pass.
9. [ ] **Go or roll back within the first hour.** Rolling back: DNS back to Vercel, then on Neon `ALTER DATABASE <neon database name> RESET default_transaction_read_only;`. Anything saved on the server in between is lost, which is why the decision is made early.
10. [ ] Pause the Vercel project, so its scheduled jobs stop (against the read-only Neon they only fail).

## 10. After go-live

- [ ] `/admin/security`: every posture check reads OK.
- [ ] Keep Neon read-only for 7 days as the rollback, then delete the Neon project and the Vercel project so no copy of personal data is left abroad.
- [ ] Update the privacy policy: it currently says the database is hosted in the United States. Also the DPIA (`docs/popia/DPIA.md`) and the sub-processor lists.
- [ ] Update `CLAUDE.md`, `docs/TO_START_EVERY_SESSION.md` and `README.md` where they say the database is on Neon.
- [ ] Monthly: `npm audit --omit=dev`, apply fixes, redeploy.
- [ ] Uptime monitor on `https://www.sebenzasa.com/api/lmi` (public, cheap).
- [ ] Write down who you phone and what you do if `/admin/security` shows a real break-in. POPIA section 22 requires telling the Regulator and the affected people as soon as reasonably possible.
