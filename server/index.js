import 'dotenv/config';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 5000;
const { server, io } = createApp();
server.listen(port, () => console.log(`Oriel is running at http://localhost:${port}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { io.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
