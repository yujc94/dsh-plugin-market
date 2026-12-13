/**
 * Offline validator for a DeepSeek Harness plugin market index.
 *
 * The Harness validates every index it fetches (`plugin-market/invalid-index`)
 * against the format-1 rules implemented here. This module mirrors those rules
 * so the repository can reject a broken index before it is committed or served,
 * and so error paths look like the ones the Harness reports:
 *
 *   $.plugins[0].versions[0].source.type must be "npm" or "git"
 *
 * Usage:
 *   node scripts/validate-index.mjs                 # validates ./index.json
 *   node scripts/validate-index.mjs path/to/index.json
 *   node scripts/validate-index.mjs index.json --base http://127.0.0.1:8765/index.json
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/u;
const LANGUAGE = /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u;
const COMMIT = /^[0-9a-f]{40}$/u;
const SEGMENT = /^[A-Za-z0-9._@+-]+$/u;
const SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/u;
const DATA_ICON = /^data:image\/(?:svg\+xml|png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/u;
/* A pragmatic stand-in for `semver.validRange`: version characters, operators and
   prerelease identifiers, so ranges such as ">=0.2.2-rc.1" pass. The Harness does
   the authoritative check. */
const RANGE = /^(?=.*[0-9])[0-9A-Za-z\s.^~<>=|*+\-]+$/u;
const ICON_MEDIA_TYPES = new Set(['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp']);
const MAX_ICON_BYTES = 32768;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const describe = (value) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value);

/** A non-empty single-line string, as every localized variant must hold. */
function localizedText(value, path, errors, { required = false } = {}) {
  if (value === undefined) {
    if (required) errors.push(`${path} is required`);
    return;
  }
  if (typeof value === 'string') {
    if (value.trim() === '') errors.push(`${path} must be a non-empty string`);
    return;
  }
  if (!isObject(value)) {
    errors.push(`${path} must be a string or an object keyed by language id`);
    return;
  }
  const languages = Object.keys(value);
  if (languages.length === 0) errors.push(`${path} must hold at least one language`);
  for (const language of languages) {
    if (!LANGUAGE.test(language)) {
      errors.push(`${path} must be keyed by a lowercase language id, got "${language}"`);
      return;
    }
    if (typeof value[language] !== 'string' || value[language].trim() === '') {
      errors.push(`${path}.${language} must be a non-empty string`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(value, 'en')) errors.push(`${path} must contain en`);
}

/** An absolute http(s) URL without credentials, query or fragment. */
function plainUrl(value, path, errors, { allowFragment = false } = {}) {
  if (typeof value !== 'string') {
    errors.push(`${path} must be a URL string`);
    return undefined;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    errors.push(`${path} must be an absolute URL, got "${value}"`);
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    errors.push(`${path} must be an http or https URL`);
  }
  if (url.username !== '' || url.password !== '') errors.push(`${path} must not carry credentials`);
  if (url.search !== '') errors.push(`${path} must not carry a query`);
  if (!allowFragment && url.hash !== '') errors.push(`${path} must not carry a fragment`);
  return url;
}

/** `/`-separated segments that stay inside a package. */
function packagePath(value, path, errors) {
  if (typeof value !== 'string') {
    errors.push(`${path} must be a package path string`);
    return;
  }
  const segments = value.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..' || !SEGMENT.test(segment))) {
    errors.push(`${path} must be slash-separated segments of [A-Za-z0-9._@+-], got "${value}"`);
  }
}

/** Mirrors the entry icon rule: a base64 raster/SVG data URL, or a URL on https or the index origin. */
function icon(value, path, errors, base) {
  if (typeof value !== 'string' || value === '') {
    errors.push(`${path} must be a non-empty string`);
    return;
  }
  const data = DATA_ICON.exec(value);
  if (data !== null) {
    const media = /^data:(image\/[a-z+]+);base64,/u.exec(value)?.[1];
    if (media === undefined || !ICON_MEDIA_TYPES.has(media)) {
      errors.push(`${path} must use image/svg+xml, image/png, image/jpeg or image/webp`);
      return;
    }
    const bytes = Buffer.from(data[1], 'base64');
    if (bytes.length === 0) errors.push(`${path} must hold a non-empty payload`);
    else if (bytes.length > MAX_ICON_BYTES) errors.push(`${path} must decode to at most ${MAX_ICON_BYTES} bytes`);
    return;
  }
  let resolved;
  try {
    resolved = new URL(value, base);
  } catch {
    errors.push(`${path} must be a data URL or a URL resolvable against the index URL`);
    return;
  }
  if (resolved.protocol !== 'https:' && resolved.origin !== new URL(base).origin) {
    errors.push(`${path} must be served over https or from the index's own origin`);
  }
}

/** npm name, git commit, or engines range rules of one version source. */
function versionSource(source, path, errors) {
  if (!isObject(source)) {
    errors.push(`${path} must be an object`);
    return;
  }
  if (source.type !== 'npm' && source.type !== 'git') {
    errors.push(`${path}.type must be "npm" or "git"`);
    return;
  }
  if (source.type === 'npm') {
    if (source.registry !== undefined) plainUrl(source.registry, `${path}.registry`, errors);
    return;
  }
  if (typeof source.url !== 'string') {
    errors.push(`${path}.url must be an https URL string`);
    return;
  }
  const url = plainUrl(source.url, `${path}.url`, errors);
  if (url === undefined) return;
  if (url.protocol !== 'https:') errors.push(`${path}.url must be an https URL`);
  if (url.href !== source.url) errors.push(`${path}.url must be in canonical form; use ${url.href}`);
  if (url.pathname.replace(/^\/+|\/+$/gu, '').split('/').length < 2) {
    errors.push(`${path}.url must name an owner and a project`);
  }
  if (/\.(?:tgz|tar\.gz)$/u.test(url.pathname)) errors.push(`${path}.url must not be an archive`);
  if (typeof source.commit !== 'string' || !COMMIT.test(source.commit)) {
    errors.push(`${path}.commit must be a full 40-character lowercase commit id`);
  }
  if (source.path !== undefined) packagePath(source.path, `${path}.path`, errors);
}

function pluginMetadata(metadata, path, errors, index) {
  if (metadata === undefined) return;
  if (!isObject(metadata)) {
    errors.push(`${path} must be an object`);
    return;
  }
  if (metadata.category !== undefined) {
    if (typeof metadata.category !== 'string' || !Object.hasOwn(index.categories, metadata.category)) {
      errors.push(`${path}.category references undeclared id "${String(metadata.category)}"`);
    }
  }
  if (metadata.keywords !== undefined) {
    if (!Array.isArray(metadata.keywords)) errors.push(`${path}.keywords must be an array of strings`);
    else if (metadata.keywords.some((keyword) => typeof keyword !== 'string')) {
      errors.push(`${path}.keywords must be an array of strings`);
    }
  }
  if (metadata.labels !== undefined) {
    if (!Array.isArray(metadata.labels)) {
      errors.push(`${path}.labels must be an array of declared ids`);
    } else {
      const seen = new Set();
      for (const label of metadata.labels) {
        if (typeof label !== 'string' || !Object.hasOwn(index.labels, label)) {
          errors.push(`${path}.labels references undeclared id "${String(label)}"`);
        } else if (seen.has(label)) {
          errors.push(`${path}.labels lists "${label}" twice`);
        } else {
          seen.add(label);
        }
      }
    }
  }
  if (metadata.sortKeys !== undefined) {
    if (!isObject(metadata.sortKeys)) {
      errors.push(`${path}.sortKeys must be an object`);
    } else {
      for (const [key, value] of Object.entries(metadata.sortKeys)) {
        if (!Object.hasOwn(index.sortKeys, key)) errors.push(`${path}.sortKeys references undeclared id "${key}"`);
        else if (typeof value !== 'number' || !Number.isFinite(value)) {
          errors.push(`${path}.sortKeys.${key} must be a finite number`);
        }
      }
    }
  }
}

function indexMetadata(metadata, errors) {
  const declared = { categories: {}, labels: {}, sortKeys: {} };
  if (metadata === undefined) return declared;
  if (!isObject(metadata)) {
    errors.push('$.metadata must be an object');
    return declared;
  }
  for (const group of ['categories', 'labels', 'sortKeys']) {
    const value = metadata[group];
    if (value === undefined) continue;
    if (!isObject(value)) {
      errors.push(`$.metadata.${group} must be an object`);
      continue;
    }
    for (const [id, declaration] of Object.entries(value)) {
      if (id === '') errors.push(`$.metadata.${group} must not declare an empty id`);
      if (!isObject(declaration)) {
        errors.push(`$.metadata.${group}.${id} must be an object`);
        continue;
      }
      if (group === 'sortKeys' && declaration.order !== 'asc' && declaration.order !== 'desc') {
        errors.push(`$.metadata.${group}.${id}.order must be "asc" or "desc"`);
      }
      localizedText(declaration.title, `$.metadata.${group}.${id}.title`, errors, { required: true });
      declared[group][id] = declaration;
    }
  }
  return declared;
}

function version(entry, path, errors, config) {
  if (!isObject(entry)) {
    errors.push(`${path} must be an object`);
    return;
  }
  if (typeof entry.version !== 'string' || !SEMVER.test(entry.version)) {
    errors.push(`${path}.version must be an exact SemVer version`);
  }
  if (!Number.isInteger(entry.publishTimestamp) || entry.publishTimestamp < 0 || entry.publishTimestamp >= 1e11) {
    errors.push(`${path}.publishTimestamp must be an integer number of seconds in [0, 10^11)`);
  }
  versionSource(entry.source, `${path}.source`, errors);
  if (entry.engines !== undefined) {
    if (!isObject(entry.engines)) {
      errors.push(`${path}.engines must be an object`);
    } else if (entry.engines.dsh !== undefined) {
      const range = entry.engines.dsh;
      if (typeof range !== 'string' || range === '') errors.push(`${path}.engines.dsh must be a non-empty range`);
      else if (range.startsWith('workspace:')) errors.push(`${path}.engines.dsh must not use a workspace protocol`);
      else if (!RANGE.test(range)) errors.push(`${path}.engines.dsh must be a SemVer range`);
    }
  }
}

function plugin(entry, path, errors, declared, base, config) {
  if (!isObject(entry)) {
    errors.push(`${path} must be an object`);
    return;
  }
  if (typeof entry.name !== 'string' || entry.name.length > 214 || !NPM_NAME.test(entry.name)) {
    errors.push(`${path}.name must be an npm package name`);
  }
  localizedText(entry.title, `${path}.title`, errors);
  localizedText(entry.description, `${path}.description`, errors);
  if (entry.icon !== undefined) icon(entry.icon, `${path}.icon`, errors, base);
  if (entry.author !== undefined && (typeof entry.author !== 'string' || entry.author.trim() === '')) {
    errors.push(`${path}.author must be a non-empty string`);
  }
  if (entry.homepage !== undefined) plainUrl(entry.homepage, `${path}.homepage`, errors, { allowFragment: true });
  if (entry.repository !== undefined) {
    if (!isObject(entry.repository)) {
      errors.push(`${path}.repository must be an object`);
    } else {
      plainUrl(entry.repository.url, `${path}.repository.url`, errors);
      if (entry.repository.directory !== undefined) {
        packagePath(entry.repository.directory, `${path}.repository.directory`, errors);
      }
    }
  }
  pluginMetadata(entry.metadata, `${path}.metadata`, errors, declared);
  if (!Array.isArray(entry.versions) || entry.versions.length === 0) {
    errors.push(`${path}.versions must be a non-empty array`);
    return;
  }
  const seen = new Set();
  entry.versions.forEach((candidate, position) => {
    version(candidate, `${path}.versions[${position}]`, errors, config);
    if (isObject(candidate) && typeof candidate.version === 'string') {
      if (seen.has(candidate.version)) errors.push(`${path}.versions duplicates ${candidate.version}`);
      seen.add(candidate.version);
    }
  });
}

/**
 * Validate a parsed index document.
 * @param document - the parsed JSON document.
 * @param options - `base` is the URL the index was fetched from; relative icons resolve against it.
 * @returns the list of problems, empty when the Harness would accept the index.
 */
export function validateIndex(document, { base = 'http://127.0.0.1:8765/index.json' } = {}) {
  const errors = [];
  if (!isObject(document)) {
    return ['$ must be an object'];
  }
  if (document.format !== 1) errors.push('$.format must be the number 1');
  const declared = indexMetadata(document.metadata, errors);
  if (!Array.isArray(document.plugins)) {
    errors.push('$.plugins must be an array');
  } else {
    const seen = new Set();
    document.plugins.forEach((entry, position) => {
      plugin(entry, `$.plugins[${position}]`, errors, declared, base, document);
      if (isObject(entry) && typeof entry.name === 'string') {
        if (seen.has(entry.name)) errors.push(`$.plugins duplicates "${entry.name}"`);
        seen.add(entry.name);
      }
    });
  }
  localizedText(document.title, '$.title', errors, { required: true });
  localizedText(document.description, '$.description', errors);
  return errors;
}

export default validateIndex;

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const baseFlag = args.indexOf('--base');
  const base = baseFlag === -1 ? 'http://127.0.0.1:8765/index.json' : args[baseFlag + 1];
  const target = args.find((argument, position) => !argument.startsWith('--') && position !== baseFlag + 1) ?? 'index.json';
  const file = resolve(root, target);
  const errors = validateIndex(JSON.parse(await readFile(file, 'utf8')), { base });
  if (errors.length === 0) {
    console.log(`ok  ${file}`);
  } else {
    console.error(`invalid  ${file}`);
    for (const error of errors) console.error(`  ${error}`);
    process.exitCode = 1;
  }
}
