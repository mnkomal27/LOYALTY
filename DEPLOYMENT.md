# MNPROJECTS LOYALTY — Deployment & Configuration Guide

Target production domain: `loyalty.mnprojects.in`

## 1. Environment Variables
Configure these strictly on the server (never prefix private secrets with `VITE_`):

- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL connection parameters.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: Used only by Drizzle schema migrations (`src/db/drizzle.config.ts`).
- `SUPER_ADMIN_INITIAL_PIN`: Optional 6-digit PIN for one-time server provisioning (leave empty to initialize via the first-run Super Admin setup screen).
- `ADMIN_RECOVERY_KEY`: Optional offline owner recovery key for Super Admin PIN resets.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`: Razorpay test or live keys.
  - Webhook URL: `https://loyalty.mnprojects.in/api/webhooks/razorpay`
  - Subscribed events: `payment.captured`, `payment.failed`
- `SMS_PROVIDER` (`twilio`, `fast2sms`, or `msg91`) and corresponding credentials (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, or `SMS_API_KEY`).

## 2. Database & Migrations
- AI Studio / Cloud SQL: Schema is managed via `src/db/schema.ts` and Drizzle Kit (`src/db/drizzle.config.ts`).
- Supabase / external PostgreSQL: Apply `supabase/migrations/0001_initial_schema.sql` (includes all 14 core tables and Row Level Security policies).

## 3. Production Build & Domain Setup
- Build command: `npm run build`
- Start command: `npm run start`
- Attach custom domain `loyalty.mnprojects.in` with automatic HTTPS in your hosting provider and configure DNS CNAME/A records.
- Enable daily automated PostgreSQL backups and point-in-time recovery.
