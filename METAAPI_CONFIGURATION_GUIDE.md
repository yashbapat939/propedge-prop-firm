# PROPEDGE — MetaApi Configuration Guide

## Step-by-Step MetaApi Post-Deployment Setup

You do not need to configure MetaApi before deploying PropEdge. Follow these steps once the website is hosted:

### Step 1: Obtain Credentials from MetaApi Dashboard
1. Log in to [https://app.metaapi.cloud](https://app.metaapi.cloud).
2. Generate an **API Access Token** from the Tokens menu.
3. Note your target MT5 Server name (e.g., `XMGlobal-MT5 6` or `ICMarketsSC-Demo`).

### Step 2: Configure PropEdge Admin Portal
1. Navigate to `http://<your-domain>/#admin`.
2. Log in using `admin@propfirm.local` / `Admin@123`.
3. Select the **MT5 Integration** tab.
4. Set Provider to **MetaApi**.
5. Paste your **API Token** and **MetaApi Account ID**.
6. Enter the **Broker Server** name and **Account Group**.
7. Click **Save Configuration**. All secrets are instantly encrypted using AES-256 before writing to storage.

### Step 3: Test Connection
Click **Test Connection**. The backend verifies:
- API token validity
- MetaApi deployment cluster reachability
- Broker server availability
The status badge will transition to `CONNECTED` upon verification.
