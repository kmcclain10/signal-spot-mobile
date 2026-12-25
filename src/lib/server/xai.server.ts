// xAI (Grok) chat client. The key is read per call and never logged or returned.
type Message = { role: 'system' | 'user'; content: string };
export class XaiError extends Error { constructor(public status: number, message: string) { super(message); } }
export type GrokReply = { content: string; usage: Record<string, any> | null; latencyMs: number };

export async function callGrok(input: { model: string; reasoningEffort?: 'none' | 'low' | 'medium' | 'high'; json?: boolean; messages: Message[]; timeoutMs: number }, fetcher: typeof fetch = fetch): Promise<GrokReply> {
  const key = process.env['XAI_API_KEY'];
  if (!key) throw new XaiError(0, 'XAI_API_KEY is not configured');
  const started = Date.now(), deadline = started + input.timeoutMs;
  const send = async (withEffort: boolean) => {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), Math.max(1, deadline - Date.now()));
    try {
      return await fetcher('https://api.x.ai/v1/chat/completions', {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: input.model, messages: input.messages, ...(withEffort && input.reasoningEffort ? { reasoning_effort: input.reasoningEffort } : {}), ...(input.json ? { response_format: { type: 'json_object' } } : {}) }),
      });
    } catch { throw new XaiError(0, 'Grok timed out or could not be reached'); } finally { clearTimeout(timer); }
  };
  let response = await send(true);
  if (response.status === 400 && input.reasoningEffort) {
    const detail = await response.text().catch(() => '');
    // Some models reject the field; retry once without it, as documented.
    if (detail.includes('reasoning_effort')) response = await send(false);
    else throw new XaiError(400, 'Grok rejected the request (400)');
  }
  if (!response.ok) { await response.body?.cancel(); throw new XaiError(response.status, `Grok request failed (${response.status})`); }
  let body: any;
  try { body = await response.json(); } catch { throw new XaiError(0, 'Grok returned an unreadable response'); }
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new XaiError(0, 'Grok returned an empty answer');
  return { content, usage: body?.usage ?? null, latencyMs: Date.now() - started };
}
