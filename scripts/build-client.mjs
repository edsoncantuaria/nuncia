import { readdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('public/js', { recursive: true, force: true });
await build({
  entryPoints: readdirSync('src/client/pages').map((file) => `src/client/pages/${file}`),
  outdir: 'public/js',
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  chunkNames: 'shared-[hash]',
  logLevel: 'warning',
});
