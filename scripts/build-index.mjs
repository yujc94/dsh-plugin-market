#!/usr/bin/env node
/**
 * Build `index.json` from `market.config.json` plus the Git history.
 *
 * Every listed version pins the full commit that last touched the plugin's
 * directory, and uses that commit's committer time as `publishTimestamp`
 * (UNIX seconds). The repository URL comes from `market.config.json`
 * (`repository.url`) or `--repo-url`.
 *
 *   node scripts/build-index.mjs
 *   node scripts/build-index.mjs --check          # validate, write nothing
 *   node scripts/build-index.mjs --repo-url https://gitee.com/you/dsh-plugin-market
 */

import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateIndex } from './validate-index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8765;
const DEFAULT_BASE = `http://127.0.0.1:${PORT}/index.json`;

const args = process.argv.slice(2);
const flag = (name) => {
  const position = args.indexOf(name);
  return position === -1 ? undefined : args[position + 1];
};
const check = args.includes('--check');

/** Locate a usable `git`, including the usual Windows install roots when PATH is stale. */
function resolveGit() {
  const candidates = [
    process.env.GIT,
    'git',
    'C:\\Program Files\\Git\\cmd\\git.exe',
    'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'cmd', 'git.exe'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      /* try the next candidate */
    }
  }
  throw new Error('git is required: install it and make it available on PATH');
}

const git = resolveGit();
const run = (...argv) => execFileSync(git, argv, { cwd: root, encoding: 'utf8' }).trim();

/** The commit and committer time that produced a plugin directory. */
function pin(dir) {
  const commit = run('log', '-1', '--format=%H', '--', dir) || run('rev-parse', 'HEAD');
  const seconds = run('log', '-1', '--format=%ct', '--', dir) || run('log', '-1', '--format=%ct');
  if (commit === '' || seconds === '') {
    throw new Error(`${dir} has no commit yet; run: git add ${dir} && git commit -m "add ${dir}"`);
  }
  return { commit, publishTimestamp: Number(seconds) };
}

/** A repository URL the index and its install specs can pin. */
function repositoryUrl(value) {
  const trimmed = value.trim().replace(/\/+$/u, '').replace(/\.git$/u, '');
  const url = new URL(trimmed);
  if (url.protocol !== 'https:') throw new Error(`repository.url must be https, got ${value}`);
  if (url.pathname.replace(/^\/+|\/+$/gu, '').split('/').length < 2) {
    throw new Error(`repository.url must name an owner and a project, got ${value}`);
  }
  return url.href.replace(/\/+$/u, '').replace(/\.git$/u, '');
}

const config = JSON.parse(await readFile(join(root, 'market.config.json'), 'utf8'));
const published = repositoryUrl(flag('--repo-url') ?? config.repository?.url ?? '');

/**
 * The `engines.dsh` ranges a version declares: whatever its own manifest states,
 * over the market-wide floor in `market.config.json`.
 */
function enginesOf(manifest) {
  const merged = { ...(config.engines ?? {}), ...(manifest.dsh?.engines ?? {}) };
  return Object.fromEntries(
    Object.entries(merged).filter(([, range]) => typeof range === 'string' && range.trim() !== ''),
  );
}

await mkdir(join(root, 'icons'), { recursive: true });
const plugins = [];

for (const declared of config.plugins ?? []) {
  const dir = String(declared.dir ?? '').replace(/\\/gu, '/').replace(/^\.?\/+|\/+$/gu, '');
  if (dir === '') throw new Error('every plugin entry needs a "dir"');
  const manifestPath = join(root, dir, 'package.json');
  if (!existsSync(manifestPath)) throw new Error(`${dir} has no package.json`);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const { commit, publishTimestamp } = pin(dir);

  /* The entry icon must resolve to https or to the index's own origin: copy the
     package's own artwork into the index directory and reference it relatively. */
  const iconFile = manifest.dsh?.icon ?? (typeof manifest.exports?.['./icon'] === 'string' ? manifest.exports['./icon'] : undefined);
  let icon;
  if (iconFile !== undefined) {
    const source = join(root, dir, iconFile);
    if (!existsSync(source)) throw new Error(`${dir} declares an icon at ${iconFile} that does not exist`);
    /* One icon per plugin name, so two packages cannot overwrite each other. */
    const target = `${manifest.name.replace(/^@/u, '').replace(/[\\/]/gu, '-')}${extname(iconFile)}`;
    await copyFile(source, join(root, 'icons', target));
    icon = `icons/${target}`;
  }

  const author = typeof manifest.author === 'string' ? manifest.author : manifest.author?.name;
  const keywords = [...new Set([...(declared.keywords ?? []), ...(manifest.keywords ?? [])])];
  const metadata = {};
  if (declared.category !== undefined) metadata.category = declared.category;
  if (keywords.length > 0) metadata.keywords = keywords;
  if (declared.labels !== undefined) metadata.labels = declared.labels;
  if (declared.sortKeys !== undefined) metadata.sortKeys = declared.sortKeys;

  const entry = { name: manifest.name };
  if (declared.title !== undefined) entry.title = declared.title;
  if (declared.description !== undefined) entry.description = declared.description;
  else if (typeof manifest.description === 'string') entry.description = manifest.description;
  if (icon !== undefined) entry.icon = icon;
  const credited = declared.author ?? author;
  if (typeof credited === 'string' && credited !== '') entry.author = credited;
  if (typeof manifest.homepage === 'string' && manifest.homepage !== '') entry.homepage = manifest.homepage;
  entry.repository = { url: published, directory: dir };
  if (Object.keys(metadata).length > 0) entry.metadata = metadata;
  const engines = enginesOf(manifest);
  entry.versions = [{
    version: manifest.version,
    publishTimestamp,
    source: { type: 'git', url: published, commit, path: dir },
    ...(Object.keys(engines).length === 0 ? {} : { engines }),
  }];
  plugins.push(entry);
  console.log(`  ${manifest.name}@${manifest.version}  ${commit.slice(0, 12)}  ${dir}`);
}

const document = {
  format: 1,
  title: config.title,
  ...(config.description === undefined ? {} : { description: config.description }),
  ...(config.metadata === undefined ? {} : { metadata: config.metadata }),
  plugins,
};

const base = flag('--base') ?? DEFAULT_BASE;
const errors = validateIndex(document, { base });
console.log(`\n${plugins.length} plugin(s), repository ${published}`);
if (errors.length > 0) {
  console.error(`\nindex is invalid (${errors.length} problem(s)); index.json was not written:`);
  for (const error of errors) console.error(`  ${error}`);
  process.exitCode = 1;
} else if (check) {
  console.log('index validates; --check wrote nothing');
} else {
  const target = resolve(root, flag('--out') ?? 'index.json');
  await writeFile(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  console.log(`wrote ${target}`);
}
