// Production build: bundle the app (ESM) and the simulation worker (IIFE) with esbuild, copy static files into dist/.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'assets'), { recursive: true });

const common = {
  bundle: true,
  target: ['es2022', 'chrome100', 'safari15.4', 'firefox100'],
  minify: !watch,
  sourcemap: true,
  legalComments: 'eof',
  logLevel: 'info',
};
const builds = [
  { ...common, entryPoints: [join(root, 'src/main.ts')], format: 'esm', outfile: join(dist, 'assets/app.js') },
  { ...common, entryPoints: [join(root, 'src/worker.ts')], format: 'iife', outfile: join(dist, 'assets/worker.js') },
];

for (const f of ['index.html', 'styles.css']) cpSync(join(root, f), join(dist, f));
if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), dist, { recursive: true });

if (watch) {
  for (const b of builds) await (await esbuild.context(b)).watch();
  console.log('watching…');
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
  const hash = Date.now().toString(36);
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
    .replace('assets/app.js', `assets/app.js?v=${hash}`)
    .replace('styles.css', `styles.css?v=${hash}`);
  writeFileSync(join(dist, 'index.html'), html);
}
