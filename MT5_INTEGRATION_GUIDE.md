# PROPEDGE — MT5 Integration Architecture Guide

## 1. Provider Adapter Architecture
PropEdge establishes an adapter pattern to interface with external trading servers. This isolates the customer-facing trading experience from the specific broker API implementation.

### Provider Interface Contract
Every provider implements `MT5ProviderInterface`:
- `testConnection(credentials)`: Verifies broker connectivity and token validity.
- `provisionAccount(challenge, user)`: Generates or assigns an MT5 trading login.
- `getAccountInfo(accountRef)`: Retrieves current equity, balance, and margin.
- `getOpenPositions(accountRef)`: Pulls open ticket records.
- `executeOrder(accountRef, orderSpec)`: Executes buy/sell commands.
- `closePosition(accountRef, ticketId)`: Liquidates an open market position.

## 2. Provider Operating Modes
- **Mode A — Standalone Mock Mode**:
  Default deployment state. Generates simulated ticks, tracks equity and drawdown locally, and allows complete end-to-end evaluation without external API dependencies.
- **Mode B — Admin-Assisted Broker Demo**:
  Allows administrators to assign existing broker demo accounts (e.g. XMGlobal, IC Markets, Pepperstone) to traders directly from the Admin Portal.
- **Mode C — Automated MetaApi Cloud Connection**:
  Connects to MetaApi REST/Streaming infrastructure to synchronize live MT5 terminal accounts.
- **Mode D — Institutional FIX / Manager API**:
  Prepared for enterprise MT5 Server Manager API connectivity under an authorized broker agreement.
