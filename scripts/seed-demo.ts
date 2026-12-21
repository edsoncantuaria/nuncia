import { getPlatformProxy } from 'wrangler';
import { getDb } from '../src/db/client';
import { clearDemoSessions, seedDemo } from '../src/seed/demo';

/**
 * Optional: fills the local D1 that `wrangler dev --local` reads with an example workspace.
 * The password is SEED_PASSWORD, or a random one printed once.
 * Set DATA_KEY to the same value the server uses, or the sealed secrets will not unseal.
 */
const proxy = await getPlatformProxy<{ DB: D1Database; DATA_KEY: string }>({
  configPath: 'wrangler.toml',
  persist: process.env.NUNCIA_PERSIST_TO ? { path: process.env.NUNCIA_PERSIST_TO } : true,
});
try {
  const db = getDb(proxy.env.DB);
  const dataKey = process.env.DATA_KEY || proxy.env.DATA_KEY;
  if (!dataKey) throw new Error('set DATA_KEY (or add it to .dev.vars) to the value the server uses');
  const created = await seedDemo(db, { DATA_KEY: dataKey }, () => Date.now(), process.env.SEED_PASSWORD || undefined);
  await clearDemoSessions(db);
  process.stdout.write(
    `Demonstration workspace created.\n  email: ${created.email}\n  password: ${created.password}\n`,
  );
} finally {
  await proxy.dispose();
}
