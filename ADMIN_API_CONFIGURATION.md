# PROPEDGE — Admin API & Security Configuration

## Administrative API Endpoints

### MT5 Infrastructure Administration
- `GET /api/admin/mt5/overview` — Retrieves provider statistics, account counts, and server health.
- `GET /api/admin/mt5/configuration` — Returns public provider configuration with masked credentials.
- `POST /api/admin/mt5/configuration` — Updates broker parameters and encrypts sensitive secrets.
- `POST /api/admin/mt5/test-connection` — Performs authenticated provider handshake.
- `GET /api/admin/mt5/sync-logs` — Retrieves telemetry logs from synchronization routines.
- `POST /api/admin/trading-accounts/:id/assign-demo` — Assigns broker demo credentials to an account.
- `POST /api/admin/trading-accounts/:id/suspend` — Suspends trading permissions.
- `POST /api/admin/trading-accounts/:id/resume` — Restores trading permissions.

### Challenge & Financial Management
- `GET /api/admin/stats` — Dashboard KPI metrics (revenue, active traders, pending payouts).
- `GET /api/admin/users` & `PUT /api/admin/users/:id` — Trader user administration.
- `GET /api/admin/challenges` & `POST /api/admin/challenges` — Dynamic challenge management.
- `GET /api/admin/payouts` & `PUT /api/admin/payouts/:id` — Payout approval and rejection.
- `GET /api/admin/audit-logs` — Immutable audit trail of administrative modifications.
