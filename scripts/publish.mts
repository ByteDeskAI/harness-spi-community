import { validate, type Catalog } from './catalog.mts';

const origin = 'https://harness-spi.helms.ai';
type Transport = typeof fetch;
async function identity(): Promise<string> {
  const endpoint = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const token = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!endpoint || !token || process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Expected main workflow identity');
  const url = new URL(endpoint);
  url.searchParams.set('audience', origin + '/community');
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' });
  const data: unknown = await response.json();
  if (!response.ok || !data || typeof data !== 'object' || !('value' in data) || typeof data.value !== 'string') {
    throw Error('Identity issuance failed');
  }
  return data.value;
}

export async function publish(catalog: Catalog, send: Transport, auth: () => Promise<string>): Promise<number> {
  async function post(check: boolean, body?: string): Promise<void> {
    const response = await send(origin + '/api/v0.1/publish' + (check ? '?check=workflow' : ''), {
      redirect: 'error', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Registry-Workflow': await auth() }, body,
    });
    if (!response.ok) throw Error('Registry refused workflow request, HTTP ' + response.status);
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || !('ok' in data) || data.ok !== true ||
      (check && (!('trust' in data) || data.trust !== 'community' || !('namespace' in data) ||
        data.namespace !== '@helms-ai/community-'))) throw Error('Unexpected registry acknowledgment');
  }
  await post(true);
  let count = 0;
  for (const item of catalog) {
    const prefix = origin + '/v0.1/contracts/' + item.slug + '/' + item.version + '/';
    async function matches(kind: 'contract' | 'tck'): Promise<boolean> {
      const response = await send(prefix + kind + '.json', { redirect: 'error', cache: 'no-store' });
      if (response.status === 404) return false;
      if (!response.ok || (await response.text()) !== item[kind]) throw Error('Immutable artifact verification failed for ' + prefix + kind);
      return true;
    }
    const present = await matches('contract');
    if (present !== await matches('tck')) throw Error('Incomplete revision ' + prefix);
    if (present) continue;
    await post(false, '{"contract":' + item.contract + ',"tck":' + item.tck + '}');
    if (!await matches('contract') || !await matches('tck')) throw Error('Missing published artifact');
    count++;
  }
  return count;
}
if (import.meta.main) {
  const cli = process.argv[2];
  if (!cli) throw Error('Expected a pinned SPI CLI');
  console.log('New revisions:', await publish(validate('.', cli), fetch, identity));
}
