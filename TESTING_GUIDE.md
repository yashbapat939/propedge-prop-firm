# PROPEDGE — Testing & Quality Assurance Guide

## Automated Test Suite

PropEdge includes a comprehensive automated test runner verifying 83 critical fintech assertions:

```bash
npm test
```

### Test Coverage Areas:
1. **Public API**: Health check, live prices, market summaries, candle history.
2. **Authentication**: Registration validation, duplicate prevention, password strength, session expiration, RBAC enforcement.
3. **Checkout & Gateway**: Coupon discount calculations, simulated gateway responses, test card decline handling.
4. **Trading Operations**: Order creation, margin validation, volume limits, position stop-loss/take-profit, position close, close-all.
5. **Risk Engine**: Decimal precision, daily drawdown limits, maximum drawdown breaches, warning notifications.
6. **Evaluation Progression**: Phase 1 completion, Phase 2 balance reset, funded account transition.
7. **Payout Pipeline**: Profit eligibility formula, split calculations, reservation of profit during pending payouts, cancellation refund.
8. **Admin Operations**: User suspension, challenge CRUD, coupon management, MT5 provider configuration, audit logging.
