# Custom MediSeek Authentication

MediSeek authentication uses Express, Neon PostgreSQL, Argon2id password hashes, and server-side sessions stored in PostgreSQL. The browser receives an HTTP-only `mediseek.sid` cookie; it does not store bearer tokens in browser storage. Every protected request reloads the current account status and role from the `users` row.

## Endpoints

- `POST /api/auth/register` creates a CUSTOMER or SELLER profile. A seller profile and its `PENDING` pharmacy record are inserted in one database transaction. ADMIN is not accepted.
- `POST /api/auth/login` verifies an Argon2id hash and rotates the session ID.
- `POST /api/auth/logout` destroys the active server-side session.
- `GET /api/auth/me` restores the profile and current role from the active session.
- `PATCH /api/auth/profile` updates the account display name.
- `POST /api/auth/password/change` changes the password and revokes every session before creating a new one.
- `POST /api/auth/password-reset/request` sends a generic, non-enumerating password setup or recovery email.
- `POST /api/auth/password-reset/confirm` consumes a hashed, expiring, single-use token and invalidates old sessions.
- `GET /api/auth/csrf` creates a synchronizer token. The client sends it in `X-CSRF-Token` on every state-changing request.

Passwords require at least 12 characters and three character classes. Argon2id uses 64 MiB memory, three iterations, and one lane. Database failures and unexpected exceptions return sanitized structured JSON.

## Existing accounts

Migration 006 preserves all existing user IDs, roles, pharmacy links, orders, medicine rows, and other records. It keeps the old external subject value as unused legacy metadata, adds nullable password hashes, and marks existing profiles `PASSWORD_SETUP_REQUIRED`. Passwords cannot be recovered from the previous identity provider.

Configure and test the SMTP sender before applying migration 006. Confirm that the existing Super Admin controls the email address on its MediSeek profile, apply the migration, then request a password setup email at `/login` → **Forgot password?**. The existing ADMIN role remains unchanged; the first-admin bootstrap command is only for a truly empty admin set and never creates a user.

Email recovery is configured with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, and `PASSWORD_RESET_URL` in `server/.env` or deployment secrets. SMTP is validated only when password setup/recovery is requested. Registration and login do not depend on email delivery. `SMTP_SECURE=true` uses implicit TLS; `false` requires STARTTLS. Production reset URLs must use HTTPS.

The live Neon database has not yet received migration 006. Do not deploy the custom-auth server against it until SMTP recovery is configured and the migration is applied in the documented order.

## Local environment

Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL`, a random `SESSION_SECRET` of at least 32 bytes, and the SMTP values listed there. A local secret can be generated with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

In development, `COOKIE_SAME_SITE=lax` and `secure=false`. Vite proxies `/api` to the local Express server. Start the API from `server/` and Vite from `client/`.

## Vercel and Render

Set `VITE_API_BASE_URL` on Vercel to the Render API origin. Set `CLIENT_ORIGIN` on Render to the exact frontend origin, `SESSION_SECRET` to a long random value, `NODE_ENV=production`, and SMTP values in the Render secret environment. The API enables credentialed CORS and uses `Secure`, `HttpOnly` cookies.

Prefer custom frontend and API domains under the same registrable domain, such as `app.example.com` and `api.example.com`, with `COOKIE_SAME_SITE=lax`. Vercel and Render default domains are cross-site; if those must be used, set `COOKIE_SAME_SITE=none` (production HTTPS is required). Some browsers block third-party cookies even with `SameSite=None`; a same-site custom domain avoids depending on third-party-cookie behavior. CSRF checks and exact CORS origins remain enabled in either configuration.
