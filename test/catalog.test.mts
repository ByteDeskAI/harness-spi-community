import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { validate } from '../scripts/catalog.mts';
import { publish } from '../scripts/publish.mts';

const cli = resolve(process.env.SPI_CLI ?? '../harness-spi/scripts/harness-spi.mts');
test('only matching immutable contract and TCK pairs pass; publishes once and verifies both artifacts', async t => {
  const root = mkdtempSync(join(tmpdir(), 'proposal-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const name = '@helms-ai__community-example@1';
  execFileSync(process.execPath, [cli, 'contract', 'init', name.replace('__', '/'), '--dir', root, '--json']);
  const dir = join(root, 'contracts', name, '1.0.0');
  cpSync(join(root, name), dir, { recursive: true });
  assert.throws(() => validate(root, cli), /Expected only/);
  unlinkSync(join(dir, 'README.md'));
  const entries = validate(root, cli);
  const item = entries[0];
  assert.ok(item);
  const base = join(root, 'base');
  cpSync(join(root, 'contracts'), join(base, 'contracts'), { recursive: true });
  const check = async (): Promise<string> => 'fixture';
  let writes = 0;
  const mock: typeof fetch = async (input, options) => {
    assert.equal(options?.redirect, 'error');
    if (options?.method === 'POST') {
      assert.equal(new Headers(options.headers).get('X-Registry-Workflow'), 'fixture');
      if (options.body) {
        writes++;
        assert.deepEqual(JSON.parse(String(options.body)), { contract: JSON.parse(item.contract), tck: JSON.parse(item.tck) });
      }
      return Response.json({ ok: true, namespace: '@helms-ai/community-', trust: 'community' });
    }
    assert.equal(options?.headers, undefined);
    return writes ? new Response(String(input).endsWith('tck.json') ? item.tck : item.contract) : new Response('', {status:404});
  };
  assert.equal(await publish(entries, mock, check), 1);
  assert.equal(await publish(entries, mock, check), 0);
  assert.equal(writes, 1);
  await assert.rejects(publish(entries, async (url, options) => options?.method ? mock(url, options) : new Response('tampered'), check), /verification failed/);
  writeFileSync(join(dir, 'tck.json'), item.tck.replace('1.0.0','1.0.1'));
  assert.throws(() => validate(root, cli), /Mismatched/);
  assert.throws(() => validate(root, cli, base), /immutable/);
  unlinkSync(join(dir, 'tck.json'));
  symlinkSync(join(root, name, 'tck.json'), join(dir, 'tck.json'));
  assert.throws(() => validate(root, cli), /regular/);
});

test('enforces 100% required operation coverage, rejects unknown op typos, and requires negative checks', t => {
  const root = mkdtempSync(join(tmpdir(), 'coverage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const name = '@helms-ai__community-kv@1';
  execFileSync(process.execPath, [cli, 'contract', 'init', name.replace('__', '/'), '--dir', root, '--json']);
  const dir = join(root, 'contracts', name, '1.0.0');
  cpSync(join(root, name), dir, { recursive: true });
  unlinkSync(join(dir, 'README.md'));

  const contractPath = join(dir, 'contract.json');
  const tckPath = join(dir, 'tck.json');
  const contract = JSON.parse(execFileSync(process.execPath, ['-e', `console.log(require('fs').readFileSync(${JSON.stringify(contractPath)}, 'utf8'))`], { encoding: 'utf8' }));
  const tck = JSON.parse(execFileSync(process.execPath, ['-e', `console.log(require('fs').readFileSync(${JSON.stringify(tckPath)}, 'utf8'))`], { encoding: 'utf8' }));

  // Add a second required operation without covering it in tck.json -> must fail!
  contract.operations.delete = {
    required: true,
    summary: 'Delete an entry by key.',
    inputSchema: { type: 'object', required: ['key'], properties: { key: { type: 'string' } } },
    outputSchema: { type: 'object', required: ['deleted'], properties: { deleted: { type: 'boolean' } } },
  };
  writeFileSync(contractPath, JSON.stringify(contract, null, 2) + '\n');
  assert.throws(() => validate(root, cli), /missing required operation coverage: delete/);

  // Cover delete, but remove all negative checks -> must fail!
  const positiveOnly = {
    ...tck,
    checks: [
      ...tck.checks.filter((c: { expectOk?: boolean }) => c.expectOk !== false),
      { id: 'delete-ok', title: 'Delete returns boolean', op: 'delete', params: { key: 'k' }, expectOk: true, assertions: [{ path: 'deleted', type: 'boolean' }] },
    ],
    negative: [],
  };
  writeFileSync(tckPath, JSON.stringify(positiveOnly, null, 2) + '\n');
  assert.throws(() => validate(root, cli), /negative or error-handling/);

  // Typo in check op name -> must fail!
  const withTypo = {
    ...positiveOnly,
    checks: [
      ...positiveOnly.checks,
      { id: 'typo', title: 'Typo op', op: 'delet', params: {}, expectOk: true },
      { id: 'unknown', title: 'Unknown op', op: '__tck_unknown__', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    ],
  };
  writeFileSync(tckPath, JSON.stringify(withTypo, null, 2) + '\n');
  assert.throws(() => validate(root, cli), /unknown operation: delet/);

  // Full coverage + negative check -> passes cleanly!
  const complete = {
    ...positiveOnly,
    checks: [
      ...positiveOnly.checks,
      { id: 'unknown-op', title: 'Unknown op returns UNSUPPORTED_OP', op: '__tck_nonexistent__', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    ],
    negative: [
      { id: 'missing-key', title: 'Reject missing key', op: 'delete', params: {}, expectErrorCode: 'INVALID_PARAMS' },
    ],
  };
  writeFileSync(tckPath, JSON.stringify(complete, null, 2) + '\n');
  const entries = validate(root, cli);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.negativeChecks, 2);
  assert.ok(entries[0]?.requiredOps.includes('delete'));
});
