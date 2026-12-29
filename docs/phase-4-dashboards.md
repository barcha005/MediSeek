# Phase 4 — Customer and seller dashboards

## Existing foundation

Phase 4 uses MediSeek's custom authentication: Argon2id password hashes, PostgreSQL-backed server sessions, and an HTTP-only cookie. Express reloads each account's current status and role from PostgreSQL for every protected request. No client-supplied role is trusted.

## Customer routes

- `/account` — account overview, medicine search, verified pharmacy search, notifications, and recent order requests.
- `/account/orders` — order request history, tracking details, and cancellation of requests that are still `REQUESTED`.
- `/account/settings` — customer display name and password settings.

Customer APIs live under `/api/customer`. Every route requires an active server session and the `CUSTOMER` role. Customer order and notification queries are scoped by the authenticated PostgreSQL user ID.

## Seller routes

- `/seller/dashboard` — pharmacy verification state and order/inventory activity counts. No revenue or payment metrics are presented.
- `/seller/dashboard/inventory` — add, edit, list, and hide medicine inventory for the seller's pharmacy.
- `/seller/dashboard/orders` — review order requests, update the allowed fulfillment status, and record delivery references.
- `/seller/dashboard/settings` — update the seller's own pharmacy details.

Seller APIs live under `/api/seller`. Every route requires an active server session and the `SELLER` role. Inventory, order, and pharmacy queries are scoped through the authenticated PostgreSQL user ID and pharmacy profile. Verification status is not seller-editable. Changing pharmacy details returns verification to `PENDING`.

## Order request semantics

Customer submissions create `REQUESTED` order requests; no payment is taken. A seller accepting a request atomically checks and decrements the requested stock. Other transitions are `REQUESTED` to `ACCEPTED` or `REJECTED`, `ACCEPTED` to `PREPARING`, `PREPARING` to `READY`, `READY` to `OUT_FOR_DELIVERY` or `DELIVERED`, and `OUT_FOR_DELIVERY` to `DELIVERED`. Status changes create a notification for the customer. There is no payment, settlement, or revenue reporting.

Only verified pharmacy listings with positive stock appear in customer medicine search. The current pharmacy search filters by city; it does not calculate geospatial distance.

## Database migration

Apply `database/migrations/002_customer_seller_dashboards.sql` after migration 001. It adds `medicines`, `orders`, `order_items`, and `notifications`, plus indexes and constraints. It does not delete or reset existing records. No sample inventory or order data is seeded.

## Validation

Request bodies and path/query parameters use Zod schemas. SQL is parameterized. Sellers cannot update another pharmacy's records because each query includes the authenticated UID and role. Public registration remains limited to `CUSTOMER` and `SELLER`; admin provisioning stays separate.

## Remaining work

Payment processing, map-based distance search, delivery-provider integrations, and order email/SMS delivery remain out of scope. A seller must be approved through the admin workflow before their listings appear in customer search.
