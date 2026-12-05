// Offline lint: transpile each TS module with esbuild (no bundling) and lint the output with core ESLint rules.
// CI runs `eslint .` with typescript-eslint on the sources instead.
import * as esbuild from 'esbuild';
import { ESLint } from 'eslint';
import { readdirSync, statSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'node_modules/.lint-tmp');
rmSync(out, { recursive: true, force: true });
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = ['src', 'tests'].flatMap((d) => walk(join(root, d))).filter((f) => f.endsWith('.ts'));
for (const f of files) {
  const { code } = await esbuild.transform((await import('node:fs')).readFileSync(f, 'utf8'), {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
  });
  const dest = join(out, relative(root, f)).replace(/\.ts$/, '.js');
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, code);
}
const eslint = new ESLint({
  cwd: out,
  overrideConfigFile: true,
  overrideConfig: {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        window: 'readonly',
        document: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        requestAnimationFrame: 'readonly',
        performance: 'readonly',
        location: 'readonly',
        history: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        matchMedia: 'readonly',
        innerWidth: 'readonly',
        innerHeight: 'readonly',
        addEventListener: 'readonly',
        devicePixelRatio: 'readonly',
        TypeError: 'readonly',
        FileReader: 'readonly',
        Image: 'readonly',
        Blob: 'readonly',
        Buffer: 'readonly',
        process: 'readonly',
        CSS: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLElement: 'readonly',
        TextDecoder: 'readonly',
        TextEncoder: 'readonly',
        Worker: 'readonly',
        atob: 'readonly',
        btoa: 'readonly',
        self: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        MessageEvent: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-fallthrough': 'error',
      'no-self-assign': 'error',
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-unsafe-finally': 'error',
      'no-useless-escape': 'off', // esbuild output escapes some characters; CI checks sources
      'prefer-const': 'error',
      'no-var': 'error',
      'no-cond-assign': 'error',
      'no-debugger': 'error',
      'no-sparse-arrays': 'error',
      'valid-typeof': 'error',
    },
  },
});
const results = await eslint.lintFiles(['**/*.js']);
const formatter = await eslint.loadFormatter('stylish');
const text = formatter.format(results);
const errors = results.reduce((n, r) => n + r.errorCount, 0);
console.log(text || `lint: ${files.length} files, 0 problems`);
rmSync(out, { recursive: true, force: true });
process.exit(errors ? 1 : 0);
