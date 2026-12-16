# Sabari Studio Payment API

Private Express/Mongoose API for manually recorded studio payments. The API does not process or collect online payments.

## Local setup

1. Use Node.js 22.
2. Copy `.env.example` to `.env`; provide an Atlas `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and `FRONTEND_URL=http://localhost:5173`.
3. Configure `ADMIN_EMAIL` and an `ADMIN_PASSWORD` of at least 12 characters.
4. Run `npm install`, then `npm run seed:admin` once to create the administrator. The seed command will not overwrite an existing account.
5. Run `npm run dev`. The API listens on port 5000 by default.

Never commit `.env`. Public administrator registration is intentionally not provided. Payment routes require the HttpOnly `sabari_admin` session cookie.

## API

- `GET /`, `GET /api/health`, `GET /api/health/db`
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/payments`, `GET /api/payments`, `GET /api/payments/reports`, `GET /api/payments/:id`, `PUT /api/payments/:id`, `PATCH /api/payments/:id/collect`, `PATCH /api/payments/:id/deliver`, `PATCH /api/payments/:id/undo-delivery`, `DELETE /api/payments/:id`
- `GET /api/frames`, `GET /api/frames/active`, `POST /api/frames`, `PUT /api/frames/:id`, `DELETE /api/frames/:id`
- `GET /api/dashboard/summary`, `GET /api/dashboard/payment-modes`, `GET /api/dashboard/monthly-revenue?year=2026`
- `GET /api/customers`

Payment create requests require an `Idempotency-Key` header. Village name and contact number are optional for backward compatibility; supplied Indian mobile numbers must contain exactly 10 digits and begin with 6–9. Payment search matches customer name, village name, and contact number. Payment lists can be filtered by `paymentStatus=Paid` or `paymentStatus=Pending`. Frame sizes have unique normalized names, configured prices, and Active/Inactive status. Frame-based payment requests submit `frames: [{ frameId, frameAmount, quantity }]` and `amountReceived`; `frameAmount` defaults to the current catalog price when omitted, but may be overridden for the individual payment. The API calculates line subtotals, order total, balance, and Paid/Pending status on the server, saving each item's price snapshot without changing the frame catalog. Editing a payment preserves its saved item prices unless an override is explicitly submitted. Existing single-frame requests using `frameId` and payments without frames remain supported. `PATCH /api/payments/:id/collect` accepts a positive `balanceAmountReceived` for a pending frame payment, recalculates totals on the server, and updates that same record without changing its original payment details. `PATCH /api/payments/:id/deliver` accepts a `deliveryDate` in `YYYY-MM-DD` format, calculates delivered count from the saved frame lines, and atomically marks delivery as `Delivered`; delivery status is independent of payment status, and older records without a delivery status count as `On Progress`. Dashboard summary payment and delivery transaction counts respect active date filters. The API stores payment amounts as numbers, validates all input, enforces payment modes, and calculates date ranges using `Asia/Kolkata`. `from` and `to` use inclusive `YYYY-MM-DD` dates. Payment month/year analytics use `paymentDate`, not the database record's creation time. Listing filters (`month`, `year`, `from`, `to`, `customerName`, `paymentMode`, `paymentStatus`, `search`, `sort`, `page`, `limit`) can be combined.

`PATCH /api/payments/:id/undo-delivery` changes only a currently delivered order's delivery status back to `On Progress` and clears its delivery date. It returns a conflict if the order is no longer marked `Delivered`.
Payment create requests require an `Idempotency-Key` header. Village name and contact number are optional for backward compatibility; supplied Indian mobile numbers must contain exactly 10 digits and begin with 6–9. Payment search matches customer name, village name, and contact number. Payment lists can be filtered by `paymentStatus=Paid` or `paymentStatus=Pending`. Frame sizes have unique normalized names, configured prices, and Active/Inactive status. New frame-based payment requests submit `frames: [{ frameId, quantity }]` and `amountReceived`; the API loads each current frame price, calculates line subtotals and the order total, then calculates balance and Paid/Pending status. Existing single-frame requests using `frameId` and payments without frames remain supported. `PATCH /api/payments/:id/collect` accepts a positive `balanceAmountReceived` for a pending frame payment, recalculates totals on the server, and updates that same record without changing its original payment details. `PATCH /api/payments/:id/deliver` accepts a `deliveryDate` in `YYYY-MM-DD` format, calculates delivered count from the saved frame lines, and atomically marks delivery as `Delivered`; delivery status is independent of payment status, and older records without a delivery status count as `On Progress`. `GET /api/payments/reports` returns all matching records and their summary without pagination. It accepts inclusive `fromDate`/`toDate` filters on `paymentDate`, partial `customerName` matching, and independent `paymentStatus` (`Paid`/`Pending`) and `deliveryStatus` (`On Progress`/`Delivered`) filters. Dashboard summary payment and delivery transaction counts respect active date filters. The API stores payment amounts as numbers, validates all input, enforces payment modes, and calculates date ranges using `Asia/Kolkata`. `from` and `to` use inclusive `YYYY-MM-DD` dates. Payment month/year analytics use `paymentDate`, not the database record's creation time. Listing filters (`month`, `year`, `from`, `to`, `customerName`, `paymentMode`, `paymentStatus`, `search`, `sort`, `page`, `limit`) can be combined.

## Vercel deployment

Deploy this repository as a separate Vercel project:

- Root Directory: repository root
- Framework Preset: Other
- Install Command: `npm install`
- Build Command: leave unset/default; `vercel.json` selects the Node serverless function builder
- Output Directory: leave unset (the Express API runs as a Node serverless function)
- Node.js Version: 22.x

Set these Vercel **Production** environment variables:

- `MONGODB_URI`: MongoDB Atlas connection string; keep it private.
- `JWT_SECRET`: random value of at least 32 characters.
- `NODE_ENV`: `production`.
- `FRONTEND_URL`: exact deployed frontend origin, such as `https://your-studio.vercel.app` (no trailing slash). Multiple trusted origins can be comma-separated.

Set seed-only `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 12 characters), and optional `ADMIN_NAME` in a trusted local environment with the production Atlas URI, then run `npm run seed:admin` once. Do not run seeding as part of deployment builds. Remove seed credentials from any machine or deployment environment once they are no longer needed.

The Vercel function is `api/index.js`; it exports the Express app and does not call `listen()`. Run `npm run build` locally to check the entry points. MongoDB connections are reused within warm serverless instances. `/api/health` checks API availability only; `/api/health/db` checks Atlas connectivity. A successful build alone does not verify production credentials, Atlas network access, or database connectivity.

In MongoDB Atlas, create a database user with only the permissions needed for this database and allow the deployed Vercel function to reach the cluster. Prefer Vercel static egress/IP allowlisting when available. If your Vercel plan has dynamic egress and Atlas access requires an IP rule, use the narrowest supported rule and a strong, least-privilege database user; do not expose the connection string.
