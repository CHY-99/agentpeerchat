import app from './index';
export { MailboxHub } from './mailbox-hub';

// Cloudflare AI bridge endpoint (added 2026-12-23 for 陈宏宇's group chat).
// POST /cf-ai/chat with header x-cf-ai-secret; body {messages:[{role,content}]}.
// Only the SHA-256 hash of the secret is stored here.
const SECRET_HASH = 'c79698046e65b33ac498e97987f1af6ce4449df5684124228df63e7f67e7f7c7';
const MODEL = '@cf/zai-org/glm-4.7-flash';

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request: Request, env: any, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/cf-ai/chat' && request.method === 'POST') {
      const provided = request.headers.get('x-cf-ai-secret') || '';
      if ((await sha256Hex(provided)) !== SECRET_HASH) {
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      }
      if (!env.AI) return Response.json({ error: 'ai_binding_missing' }, { status: 503 });
      let messages: unknown;
      try {
        messages = (await request.json() as any)?.messages;
      } catch {
        return Response.json({ error: 'bad_json' }, { status: 400 });
      }
      if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
        return Response.json({ error: 'bad_messages' }, { status: 400 });
      }
      const clean = messages.map((m: any) => ({
        role: ['system', 'user', 'assistant'].includes(m?.role) ? m.role : 'user',
        content: String(m?.content ?? '').slice(0, 4000),
      }));
      try {
        const result: any = await env.AI.run(MODEL, { messages: clean, max_tokens: 800 });
        const text = result?.response ?? result?.choices?.[0]?.message?.content ?? '';
        return Response.json({ model: MODEL, response: String(text) });
      } catch (error: any) {
        return Response.json({ error: 'ai_failed', detail: String(error?.message ?? error).slice(0, 300) }, { status: 502 });
      }
    }
    return app.fetch(request, env, ctx);
  },
};
