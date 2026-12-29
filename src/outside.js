// How the gate reaches the real tools. The demo has one adapter, for the small town in demo/town.js.
// A real one (a bank, a site, a mail server) needs the same six functions.
export class NoAnswer extends Error {}

export function townAdapter({ url, key }) {
  const call = async (method, path, body) => {
    let reply;
    try {
      reply = await fetch(url + path, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    } catch { throw new NoAnswer('No answer came back.'); }
    const json = await reply.json();
    if (!reply.ok) throw new Error(json.error);
    return json;
  };
  return {
    bill: (id) => call('GET', `/bills/${encodeURIComponent(id)}`),
    inbox: (agent) => call('GET', `/inbox/${encodeURIComponent(agent)}`),
    did: (ref) => call('GET', `/did/${encodeURIComponent(ref)}`),
    pay: (ref, { bill }, expected) => call('POST', '/pay', { ref, bill, expected }),
    publish: (ref, { to, text }) => call('POST', '/publish', { ref, to, text }),
    send: (ref, { to, text }) => call('POST', '/send', { ref, to, text }),
  };
}
