# PROPEDGE — Environment Setup & Configuration

## Environment Variables Reference

Create a `.env` file in the project root:

```bash
# Server Environment
NODE_ENV=production
PORT=3000

# Security & Secrets
JWT_SECRET=c59b20b2984fe754c0e668c24c7f074d22da6e5d8ff551f1589178ad04f9da74
ENCRYPTION_KEY=e83a991f24d78be8c467a91724d27f88459e924a73d348a12ef843719da6b421

# MT5 Provider Settings (Optional during deployment)
MT5_PROVIDER=mock
MT5_MODE=demo
MT5_API_BASE_URL=https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai
MT5_API_TOKEN=
MT5_ACCOUNT_ID=
MT5_SERVER=XMGlobal-MT5 6

# Payment Gateway Configuration
PAYMENT_PROVIDER=simulated
PAYMENT_KEY_ID=
PAYMENT_KEY_SECRET=
PAYMENT_WEBHOOK_SECRET=

# Email SMTP Settings
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=
EMAIL_PASSWORD=
```
