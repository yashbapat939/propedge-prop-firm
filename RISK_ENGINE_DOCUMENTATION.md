# PROPEDGE — Risk Management Engine & Breach Enforcement

## Exact Risk Calculation Methodology

### 1. Daily Loss Limit (Default: 5%)
- Daily loss baseline is established at 00:00:00 UTC using the account's starting daily equity:
  $$\text{Daily Baseline} = \text{Day Start Equity}$$
  $$\text{Daily Loss Limit} = \text{Account Size} \times \frac{\text{Daily Loss \%}}{100}$$
  $$\text{Daily Loss Used} = \max(0, \text{Daily Baseline} - \text{Current Equity})$$
- If $\text{Daily Loss Used} \ge \text{Daily Loss Limit}$, the account is instantly marked as `FAILED`.

### 2. Maximum Drawdown (Default: 10%)
- Evaluated continuously across closed trades and open floating positions:
  $$\text{Max Drawdown Limit} = \text{Account Size} \times \frac{\text{Max Drawdown \%}}{100}$$
  $$\text{Drawdown Used} = \max(0, \text{Account Size} - \text{Current Equity})$$
- When $\text{Drawdown Used} \ge \text{Max Drawdown Limit}$, the challenge fails.

### 3. Profit Target & Minimum Trading Days
- Phase 1 Target: 8% ($\$800$ on $\$10,000$ account)
- Phase 2 Target: 5% ($\$500$ on $\$10,000$ account)
- Minimum Trading Days: 4 or 5 unique UTC days with closed trades.
- When both target and minimum days are fulfilled with 0 open positions, the account advances automatically.
