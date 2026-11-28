# PROPEDGE — Account Provisioning & Lifecycle Guide

## Lifecycle Workflow

```
Customer Checkout & Payment Verification
                 │
                 ▼
Create Payment Record (status: PAID)
                 │
                 ▼
Check MT5 Provider Configuration State
     ├── If MT5 Not Configured / Standalone:
     │   └── Create Account in PENDING_MT5_SETUP state
     │       Display: "Your challenge is purchased successfully. 
     │                 Trading account activation is pending platform integration."
     └── If MT5 Active & Verified:
         └── Request Account Provisioning from Broker
             Save Actual MT5 Login ID & Server
             Set Status: ACTIVE
```

### Supported Account States
- `PENDING_PAYMENT`: Awaiting gateway confirmation.
- `PENDING_MT5_SETUP`: Payment confirmed; waiting for broker server assignment.
- `ACTIVE`: Fully tradeable in web terminal or external MT5 terminal.
- `PASSED`: Evaluation profit target and minimum trading days fulfilled.
- `FAILED`: Daily loss or maximum drawdown breach detected.
- `FUNDED`: Passed all evaluation stages; eligible for profit split payouts.
- `SUSPENDED`: Temporarily halted by administrative safety control.
