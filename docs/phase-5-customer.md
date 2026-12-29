# Phase 5 customer dashboard

The customer workspace is protected by PostgreSQL-backed server sessions and a live `CUSTOMER` role check. Customer queries derive their profile scope from the authenticated PostgreSQL user ID. Seller and Admin routers remain separate.

## Customer features

- Search and filter verified medicine listings by name, category, city, pharmacy, price, and stock; open listing details and see prescription-required or unconfirmed-status notices.
- Browse verified pharmacies as a list or Leaflet/OpenStreetMap map. Geolocation is optional. The API returns coordinates only after an Admin marks a verified pharmacy location `APPROVED`; unapproved or absent location data produces no pin.
- Keep a browser-local cart, adjust quantities, and submit a single-pharmacy order request. The server recalculates price and checks listed stock in a transaction. Checkout records a delivery address and a payment preference; no online payment or paid status exists.
- View order history/tracking, notifications, customer profile settings, and saved addresses.

## Pharmacy location workflow

Sellers can submit coordinates for their own pharmacy under Seller Workspace → Pharmacy details. Coordinates must be genuine for the pharmacy and are set back to `PENDING` when changed. An Admin can approve or reject coordinates with `PATCH /api/admin/pharmacies/:pharmacyId/location`, using an active session for an existing ADMIN profile and `{ "status": "APPROVED" }` or `{ "status": "REJECTED" }`. Approval requires a verified pharmacy and valid coordinate pair. Existing pharmacies have no fabricated coordinates and remain absent from the map until this workflow is completed.

## Migration

`database/migrations/003_customer_marketplace.sql` and `004_medicine_prescription_status.sql` were applied to the configured Neon database and their columns/table were verified. Both are additive: no existing customer, pharmacy, medicine, or order rows were deleted or reset. Existing medicine listings stay classified as `UNKNOWN` until the pharmacy reviews their prescription status.
