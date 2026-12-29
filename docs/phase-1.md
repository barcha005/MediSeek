# MediSeek project foundation

MediSeek is an existing React and Vite client with an Express API and Neon PostgreSQL database. The product includes customer, seller, and admin workspaces, pharmacy verification, medicine inventory, and order requests.

Authentication is being migrated from Firebase to MediSeek-managed accounts. The target uses Argon2id password hashes, server-side PostgreSQL sessions, HTTP-only cookies, CSRF protection, and roles loaded from the existing PostgreSQL user profiles. See [phase-3-auth.md](phase-3-auth.md) for the rollout requirements and migration status.

Do not reset or recreate the existing database or user profiles. Migration 006 is additive and must only be applied after the current Super Admin's email-based password recovery has been configured and verified.
