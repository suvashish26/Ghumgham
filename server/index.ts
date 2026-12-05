import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { getConfig } from './config.js';
import { GhumGhamStore } from './db/store.js';
import { createApiRouter } from './routes/api.js';

const config = getConfig();
const dbPath = path.join(config.dataDir, 'ghumgham.sqlite');
const store = new GhumGhamStore(dbPath);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.use('/api', createApiRouter(store));

const distDir = path.resolve(process.cwd(), 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(config.port, () => {
  console.log(`GhumGham KTM server running on http://localhost:${config.port}`);
});
