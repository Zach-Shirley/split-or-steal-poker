import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { name: string };

/**
 * Writes sw.js into the build output with every built file precached, so the game
 * installs and plays offline. All URLs are relative to the worker, so the same build
 * works at / (Vercel) and under /play/<slug>/ (Foundry Arcade).
 */
function offlineWorker(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'offline-worker',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const out = path.resolve(config.root, config.build.outDir);
      const list = (dir: string, prefix = ''): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? list(path.join(dir, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`]);
      const files = list(out).filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const hash = createHash('sha1');
      for (const f of files) hash.update(f).update(fs.readFileSync(path.join(out, f)));
      const template = fs.readFileSync(path.resolve(config.root, 'scripts/sw-template.js'), 'utf8');
      const sw = template
        .replace('__CACHE__', JSON.stringify(`${pkg.name}:${config.base}:${hash.digest('hex').slice(0, 10)}`))
        .replace('__PREFIX__', JSON.stringify(`${pkg.name}:${config.base}:`))
        .replace('__FILES__', JSON.stringify(['./', ...files]));
      fs.writeFileSync(path.join(out, 'sw.js'), sw);
    },
  };
}

// Base path: `--base=/play/<slug>/` on the command line wins, then BASE_PATH, then '/'.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), offlineWorker()],
});
