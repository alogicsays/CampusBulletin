import { app } from './app.js'; import { env } from './config/env.js'; import { seedDemoNotices } from './services/localStore.js';
if (env.storageMode === 'local') { const result = await seedDemoNotices(); if (result.seeded) console.log(`Seeded ${result.count} local demo notices.`); }
app.listen(env.port,()=>console.log(`Noticeboard API running on :${env.port} (${env.storageMode} storage)`));
