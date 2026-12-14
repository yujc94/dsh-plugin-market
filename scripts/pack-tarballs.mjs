#!/usr/bin/env node
/**
 * Pack every plugin into an installable tarball under `dist/`.
 *
 * These are the offline install packages: on a machine that cannot reach the
 * Git host, paste the absolute path of one of them into the 「添加插件」 field.
 *
 *   node scripts/pack-tarballs.mjs
 *
 * Requires pnpm: either on PATH, or the one shipped with the DSH runtime.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');

/** A pnpm command that runs with the current node: `[command, ...argsPrefix]`. */
function resolvePnpm() {
  const node = process.execPath;
  const bundled = join(
    process.env.USERPROFILE ?? process.env.HOME ?? '',
    '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs',
  );
  if (existsSync(bundled)) return [node, [bundled]];
  const probe = spawnSync('pnpm', ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) return ['pnpm', []];
  throw new Error('pnpm is required: put it on PATH, or install the DSH runtime that bundles it');
}

const [command, prefix] = resolvePnpm();
const config = JSON.parse(await readFile(join(root, 'market.config.json'), 'utf8'));
await mkdir(out, { recursive: true });

for (const declared of config.plugins ?? []) {
  const dir = resolve(root, String(declared.dir ?? ''));
  if (!existsSync(join(dir, 'package.json'))) {
    console.warn(`skip ${declared.dir}: no package.json`);
    continue;
  }
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  execFileSync(command, [...prefix, 'pack', '--pack-destination', out, '--dir', dir], {
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  });
  console.log(`  ${manifest.name}@${manifest.version}`);
}

console.log(`\npacked into ${out}`);
