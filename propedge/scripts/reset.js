// npm run reset  -> deletes data/db.json (and uploads) so the demo data is re-created on the next start
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'data');
['db.json', 'db.json.tmp'].forEach((f) => { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* ignore */ } });
const up = path.join(dir, 'uploads');
if (fs.existsSync(up)) fs.readdirSync(up).forEach((f) => fs.unlinkSync(path.join(up, f)));
console.log('Data reset. Start the server again to re-create the demo data.');
