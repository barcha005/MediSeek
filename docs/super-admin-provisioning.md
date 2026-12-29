# Super Admin access

The existing Super Admin profile, database ID, and `ADMIN` role are preserved by migration 006. Existing profiles have no recoverable local password hash, so their owners must complete the one-time password setup flow through the configured SMTP recovery email before using custom authentication.

Public registration accepts only `CUSTOMER` and `SELLER`. A browser-supplied role is never trusted for authorization. Every admin endpoint requires an active server-side session and reloads the ADMIN role from PostgreSQL.

`POST /api/admin/users/:userId/grant-admin` is available only to an existing ADMIN and updates the role of an existing MediSeek profile. It does not create users. The one-time `npm run bootstrap:super-admin` command is reserved for a database with no ADMIN profile; it promotes an existing profile by normalized email and refuses to run if an ADMIN already exists. Do not run it for the existing Super Admin.
