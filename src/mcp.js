// The MCP server an agent starts (stdio). It has no keys. It only carries calls to the gate.
import { createInterface } from 'node:readline';

export async function serve({ gate, token, input = process.stdin, output = process.stdout }) {
  const send = (message) => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const ask = async (method, body) => {
    const reply = await fetch(gate, { method, headers: { authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    const json = await reply.json();
    if (!reply.ok) throw new Error(json.error);
    return json;
  };
  for await (const line of createInterface({ input })) {
    if (!line.trim()) continue;
    let request;
    try { request = JSON.parse(line); } catch { send({ id: null, error: { code: -32700, message: 'Not valid JSON' } }); continue; }
    const { id, method, params } = request;
    if (id === undefined) continue;
    try {
      if (method === 'initialize') {
        send({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'whosaidgo', version: '0.2.0' } } });
      } else if (method === 'ping') send({ id, result: {} });
      else if (method === 'tools/list') send({ id, result: { tools: await ask('GET') } });
      else if (method === 'tools/call') {
        const content = (result) => [{ type: 'text', text: JSON.stringify(result) }];
        try { send({ id, result: { content: content(await ask('POST', { tool: params.name, args: params.arguments })) } }); } catch (e) { send({ id, result: { isError: true, content: [{ type: 'text', text: e.message }] } }); }
      } else send({ id, error: { code: -32601, message: 'Not supported' } });
    } catch (e) { send({ id, error: { code: -32603, message: e.message } }); }
  }
}
