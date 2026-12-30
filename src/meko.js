// A small client for Meko's MCP and REST endpoints. No dependencies.
// The same code reaches local Meko and Meko Cloud. For the cloud, set WHOSAIDGO_MEKO_URL and WHOSAIDGO_MEKO_TOKEN.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LOCAL_TOKEN = fileURLToPath(new URL('../.meko-home/data/client.token', import.meta.url));

export class MekoError extends Error {}

export class Meko {
  constructor({ url, token } = {}) {
    this.url = url ?? process.env.WHOSAIDGO_MEKO_URL ?? 'http://127.0.0.1:7877/mcp';
    this.token = token ?? process.env.WHOSAIDGO_MEKO_TOKEN ?? readLocalToken();
    this.nextId = 1;
  }

  // Only local Meko can read a file from this computer's disk, so that tool tells the two apart. Asked once.
  isCloud() {
    this.cloud ??= this.rpc('tools/list', {}).then(({ tools }) => !tools.some((t) => t.name === 'knowledgebase_upload_file'));
    return this.cloud;
  }

  async rpc(method, params) {
    let reply;
    try {
      reply = await fetch(this.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${this.token}`,
          'user-agent': 'whosaidgo/0.2',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
      });
    } catch {
      throw new MekoError(`Meko does not answer at ${this.url}.${/127\.0\.0\.1|localhost/.test(this.url) ? ' Start it with scripts/meko.sh start' : ''}`);
    }
    if (!reply.ok) throw new MekoError(`Meko said ${reply.status} to ${method}`);
    const type = reply.headers.get('content-type') ?? '';
    const text = await reply.text();
    const body = JSON.parse(type.includes('event-stream') ? text.match(/^data: (.*)$/m)[1] : text);
    if (body.error) throw new MekoError(`${method}: ${body.error.message}`);
    return body.result;
  }

  // Meko answers most mistakes with isError false and an {error, detail} body, so check for both.
  async call(tool, args = {}) {
    const result = await this.rpc('tools/call', { name: tool, arguments: args });
    const text = result.content?.[0]?.text ?? '';
    let body;
    try { body = JSON.parse(text); } catch { throw new MekoError(`${tool}: ${text}`); }
    if (result.isError || body?.error) throw new MekoError(`${tool}: ${body?.error ?? text} ${body?.detail ?? ''}`.trim());
    return body;
  }

  async rest(path, { method = 'GET', body } = {}) {
    // Local: the same address. Cloud: mcp.mekodata.ai has its REST at api.mekodata.ai.
    const base = this.url.replace(/^(https:\/\/)mcp\./, '$1api.').replace(/\/mcp\/?$/, '/api/v1');
    const reply = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json', 'user-agent': 'whosaidgo/0.2' },
      body: body && JSON.stringify(body),
    });
    const text = await reply.text();
    const json = text ? JSON.parse(text) : {};
    if (!reply.ok) throw new MekoError(`${method} ${path}: ${reply.status} ${json.error?.code ?? ''} ${json.error?.message ?? ''}`);
    return json.data;
  }
}

function readLocalToken() {
  try { return readFileSync(LOCAL_TOKEN, 'utf8').trim(); } catch { return ''; }
}
