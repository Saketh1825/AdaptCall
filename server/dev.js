// One command for development: API on :5000, app with hot reload on :3000.
import { createServer } from 'vite';
import 'dotenv/config';
import { createApp } from './app.js';

createApp().server.listen(5000);
const vite = await createServer({ root: 'client', configFile: 'client/vite.config.js' });
await vite.listen();
vite.printUrls();
