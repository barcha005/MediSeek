# MediSeek

MediSeek is an existing pharmacy discovery and order-request application. It uses React, Vite, Tailwind CSS, Express, Neon PostgreSQL, Leaflet, and Google Gemini.

## Project layout

- `client/` — React and Vite frontend
- `server/` — Express API
- `database/migrations/` — ordered PostgreSQL migrations
- `docs/` — feature and deployment notes

## Local development

1. Install Node.js dependencies with `npm ci` in `client/` and `server/`.
2. Copy `server/.env.example` to `server/.env` and configure the database, session, SMTP, and any enabled AI settings. Do not commit `.env` files.
3. Set `VITE_API_BASE_URL` only when the API is not reached through the local Vite proxy. See `client/.env.example`.
4. Start the API with `npm run dev` in `server/`, then start Vite with `npm run dev` in `client/`.

The custom-auth API requires migration 006 and refuses startup when the required schema is absent. Do not apply that migration to the live database until SMTP password recovery has been configured and the existing Super Admin's email ownership has been verified. Existing profiles have no password that can be imported from Firebase; they retain their PostgreSQL IDs and roles and must complete password setup.

## Checks

Run `npm test` and `npm run build` from `client/`. Run `npm test` from `server/`. These commands do not modify the production database.

See [custom authentication and rollout](docs/phase-3-auth.md), [dashboard behavior](docs/phase-4-dashboards.md), and [Super Admin provisioning](docs/super-admin-provisioning.md).
