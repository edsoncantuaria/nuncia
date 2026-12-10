import { getPlatformProxy } from 'wrangler';
import { getDb } from '../src/db/client';
import { clearDemoSessions, seedDemo } from '../src/seed/demo';

/**
 * Fills the local D1 that `wrangler dev --local` reads, with the demonstration workspace.
 * Set DATA_KEY to the same value the server uses, or the sealed secrets will not unseal.
 */
const proxy = await getPlatformProxy<{ DB: D1Database; DATA_KEY: string }>({
  configPath: 'wrangler.toml',
  persist: process.env.MAREY_PERSIST_TO ? { path: process.env.MAREY_PERSIST_TO } : true,
});
try {
  const db = getDb(proxy.env.DB);
  const dataKey = process.env.DATA_KEY || proxy.env.DATA_KEY;
  const created = await seedDemo(db, { DATA_KEY: dataKey }, () => Date.now());
  await clearDemoSessions(db);
  process.stdout.write(
    `Demonstration workspace created.\n  email: ${created.email}\n  password: ${created.password}\n`,
  );
} finally {
  await proxy.dispose();
}
