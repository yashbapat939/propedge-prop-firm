# PROPEDGE — Production Deployment Guide

## Deployment Instructions

### Option 1: Persistent Node.js Server (Render / Railway / VPS)
1. Push your repository to GitHub.
2. Create a Web Service in your cloud console.
3. Configure Build Command: `npm install`
4. Configure Start Command: `npm start`
5. Set `NODE_ENV=production` and `PORT=3000`.
6. PropEdge will start up immediately without requiring any MT5 credentials.

### Option 2: PM2 Process Manager
```bash
npm install -g pm2
pm2 start propedge/server.js --name "propedge"
pm2 save
pm2 startup
```

### Health Check Endpoint
Verify your deployment with:
```bash
curl http://localhost:3000/api/health
```
Response:
```json
{"ok":true,"time":"2026-11-26T17:50:00.000Z"}
```
