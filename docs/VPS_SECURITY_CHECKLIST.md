# VPS security checklist (South African server move)

Written 2026-12-07 with the security audit. The audit report itself is kept
out of the repository on purpose (it is git-ignored); ask the founder for it.

On Vercel, the platform did a lot of security work without being asked: it
terminated TLS, overwrote the client-address headers, ran the scheduled jobs,
isolated each request and patched the operating system. On a VPS every one of
those becomes your job. This list is the complete set. Do not go live until
every box in sections 1 to 6 is ticked.

## 1. Before the server exists

- [x] The GitHub repository is private (confirmed 2026-12-07). Keep it that way.
- [ ] Generate NEW values for every secret. Never copy the Vercel ones across:
  - [ ] `BETTER_AUTH_SECRET`: `openssl rand -base64 48` (everyone is signed out once, which is fine).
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

## 3. The database

- [ ] Postgres listens on localhost only. If it runs in Docker, publish it as `127.0.0.1:5432:5432`, never `5432:5432`: Docker opens published ports straight through `ufw`, so a plain `-p 5432:5432` puts the database on the internet even with the firewall on. (`docs/AWS_EC2_DOCKER_POSTGRES_GUIDE.md` was written for the old split layout and now carries a warning at the top; do not follow its networking steps.)
- [ ] The app connects as its own database role, not `postgres`, with rights on its own database only.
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
- [ ] `SEBENZA_E2E_HTTP` is NOT set (the app now refuses to start if it is, on any non-localhost URL).
- [ ] Environment file readable only by the app user (`chmod 600`, owner `sebenza`).
- [ ] Rate-limit counts live in the database (`rate_limit_hits`, migration 0086) in production, so the limits hold across processes and restarts. Leave `SEBENZA_RATE_LIMIT_STORE` unset. Still start with ONE app process: the library's own limiter on the few remaining `/api/auth/*` endpoints is per process.
- [ ] `SEBENZA_ALLOW_PRIVATE_OUTBOUND` is NOT set, unless you deliberately run a self-hosted model or S3-compatible store on the private network. Without it the server refuses admin-typed endpoints that point at internal addresses.
- [ ] Run under `systemd` (or Docker with `restart: unless-stopped`) so a crash restarts it.
- [ ] `EMAIL_TRANSPORT` is not `console`, or an email integration is enabled on `/admin/integrations`. With the console transport, password-reset links are written to the server log.
- [ ] Build on the server or in CI from the private repo: `npm ci && npm run build`. Never copy `node_modules` from a Windows machine.

## 6. Scheduled jobs

On Vercel, `vercel.json` ran the scheduled jobs (25 of them). On the VPS nothing runs them unless a
crontab does. One of them hard-deletes erased accounts, which is a POPIA duty.

- [ ] `/etc/sebenza/cron.env` exists, mode 600, containing `CRON_SECRET=...`.
- [ ] `node scripts/print-crontab.mjs http://127.0.0.1:3000 | sudo tee /etc/cron.d/sebenza`
- [ ] Next morning: `/admin/security`, section "Scheduled jobs", shows every job "On time".
- [ ] One of the jobs (`security-digest`, 05:30 UTC) emails every admin account on days with something to act on. Make sure the admin accounts use mailboxes somebody reads.

## 7. After go-live

- [ ] `/admin/security`: every posture check reads OK.
- [ ] Decommission the Vercel project and the US-hosted Neon database once the data is confirmed on the new server (then delete the Neon project so no copy of personal data is left abroad).
- [ ] Update the privacy policy: it currently says the database is hosted in the United States.
- [ ] Monthly: `npm audit --omit=dev`, apply fixes, redeploy.
- [ ] Uptime monitor on `https://www.sebenzasa.com/api/lmi` (public, cheap).
- [ ] Write down who you phone and what you do if `/admin/security` shows a real break-in. POPIA section 22 requires telling the Regulator and the affected people as soon as reasonably possible.
