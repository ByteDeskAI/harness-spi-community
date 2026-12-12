import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

interface Revision {
  readonly slug: string;
  readonly version: string;
  readonly path: string;
  readonly contract: string;
  readonly tck: string;
}
export type Catalog = readonly Revision[];
const epoch = /^@helms-ai__community-[a-z][a-z0-9-]{0,51}@(?:[1-9]\d*|0\.(?:0|[1-9]\d*))$/;
const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
function children(dir: string): string[] {
  if (!lstatSync(dir).isDirectory()) throw Error('Expected a real directory');
  return readdirSync(dir).sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
}
function file(path: string): string {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > 250_000) throw Error('Expected a regular JSON file under 250 KB');
  const raw = readFileSync(path, 'utf8');
  const data: unknown = JSON.parse(raw);
  if (JSON.stringify(data, null, 2) + '\n' !== raw) throw Error('Use canonical JSON with two spaces and a final newline');
  return raw;
}
function check(cli: string, ...args: string[]): void {
  const output = execFileSync(process.execPath, [cli, 'contract', ...args, '--json'],
    { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
  const result: unknown = JSON.parse(output);
  if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true ||
      (args[0] === 'diff' && (!('versionCompliant' in result) || result.versionCompliant !== true ||
        !('breaking' in result) || !isDeepStrictEqual(result.breaking, [])))) throw Error('Contract validation or compatibility failed');
}

export function validate(root: string, cli: string, base?: string): Catalog {
  const dir = resolve(root, 'contracts');
  const catalog: Revision[] = [];
  const previousRoot = base && resolve(base, 'contracts');
  if (previousRoot && existsSync(previousRoot)) {
    for (const slug of children(previousRoot)) {
      children(dir);
      for (const version of children(join(previousRoot, slug))) {
        children(join(dir, slug));
        children(join(dir, slug, version));
        for (const item of ['contract.json', 'tck.json']) {
          if (file(join(previousRoot, slug, version, item)) !== file(join(dir, slug, version, item))) {
            throw Error('Published versions are immutable');
          }
        }
      }
    }
  }
  if (!lstatSync(dir, { throwIfNoEntry: false })) return catalog;
  for (const slug of children(dir)) {
    if (!epoch.test(slug)) throw Error('Invalid community channel');
    let prior: string | undefined;
    for (const version of children(join(dir, slug))) {
      if (!semver.test(version) || version.length > 32) throw Error('Use a stable SemVer revision');
      const path = join(dir, slug, version);
      if (!isDeepStrictEqual(children(path), ['contract.json', 'tck.json'])) throw Error('Expected only contract.json and tck.json');
      const contract = file(join(path, 'contract.json'));
      const tck = file(join(path, 'tck.json'));
      const spec: unknown = JSON.parse(contract);
      const suite: unknown = JSON.parse(tck);
      if (!spec || typeof spec !== 'object' || !('id' in spec) || spec.id !== slug.replace('__', '/') ||
          !('version' in spec) || spec.version !== version || 'trust' in spec || 'publisher' in spec ||
          !('owner' in spec) || spec.owner !== '@helms-ai' || !('namespace' in spec) || spec.namespace !== 'org' ||
          !suite || typeof suite !== 'object' || !('contract' in suite) || suite.contract !== spec.id ||
          !('version' in suite) || suite.version !== version || !('checks' in suite) ||
          !Array.isArray(suite.checks) || !suite.checks.length) throw Error('Mismatched contract, revision or TCK');
      check(cli, 'lint', path);
      check(cli, 'validate', path);
      if (prior) check(cli, 'diff', join(prior, 'contract.json'), join(path, 'contract.json'));
      prior = path;
      catalog.push({ slug, version, path, contract, tck });
    }
  }
  return catalog;
}

export function checkChanges(candidate: string, baseSha: string): void {
  if (!/^[a-f0-9]{40}$/.test(baseSha)) throw Error('Invalid base revision');
  const paths = execFileSync('git', ['-C', candidate, 'diff', '--name-only', '-z', '--no-renames', baseSha, 'HEAD'])
    .toString().split('\0').filter(Boolean);
  const data = paths.filter(p => p.startsWith('contracts/'));
  if (data.length && paths.length !== data.length) throw Error('Keep maintenance changes separate from submissions');
  for (const name of data) {
    const entry = execFileSync('git', ['-C', candidate, 'ls-tree', 'HEAD', '--', name]).toString();
    if (!entry.startsWith('100644 blob ')) throw Error('Only non-executable file additions are allowed');
  }
}

if (import.meta.main) {
  const [root, cli, base, sha] = process.argv.slice(2);
  if (!root || !cli) throw Error('Usage: catalog.mts <candidate> <SPI CLI> [base checkout] [base sha]');
  if (sha) checkChanges(root, sha);
  console.log('Verified revisions:', validate(root, cli, base).length);
}
