import { SarvamAIClient, SarvamAIError } from 'sarvamai';

/** Everything that talks to Sarvam goes through here. The key never leaves the server. */

export type FailCode = 'key' | 'credits' | 'busy' | 'bad' | 'limit' | 'answer';

export class Fail extends Error {
  constructor(public status: number, public code: FailCode, message: string = code) {
    super(message);
  }
}

export const isMock = () => process.env.MOCK_SARVAM === '1';

let cached: { key: string; client: SarvamAIClient } | null = null;

export function sarvam(): SarvamAIClient {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Fail(503, 'key', 'SARVAM_API_KEY is not set');
  if (cached?.key !== key) {
    cached = { key, client: new SarvamAIClient({ apiSubscriptionKey: key, timeoutInSeconds: 50 }) };
  }
  return cached.client;
}

/** The status code is the reliable part of a Sarvam error; the body differs by service. */
export function toFail(e: unknown): Fail {
  if (e instanceof Fail) return e;
  if (e instanceof SarvamAIError) {
    const s = e.statusCode;
    if (s === 402) return new Fail(402, 'credits');
    if (s === 401 || s === 403) return new Fail(503, 'key');
    if (s === 429) return new Fail(429, 'busy');
    if (s && s >= 400 && s < 500) return new Fail(400, 'bad', e.message);
    return new Fail(502, 'busy', e.message);
  }
  if (e instanceof SyntaxError) return new Fail(400, 'bad', 'The request was not valid JSON');
  return new Fail(502, 'busy', e instanceof Error ? e.message : String(e));
}

// A light brake so a public demo link can't be used to drain the credits. It is per server
// instance, so it slows abuse rather than stopping it.
const hits = new Map<string, { n: number; since: number }>();
const PER_MINUTE = 120;

function guard(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (origin && host && new URL(origin).host !== host) throw new Fail(403, 'bad', 'Wrong origin');
  const who = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const now = Date.now();
  const h = hits.get(who);
  if (!h || now - h.since > 60_000) {
    if (hits.size > 5000) hits.clear();
    hits.set(who, { n: 1, since: now });
  } else if (++h.n > PER_MINUTE) {
    throw new Fail(429, 'limit');
  }
}

export function route(fn: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      guard(request);
      return await fn(request);
    } catch (e) {
      const f = toFail(e);
      if (f.code !== 'key') console.error(`[${new URL(request.url, 'http://x').pathname}]`, f.status, f.code, f.message);
      return Response.json({ error: f.code }, { status: f.status });
    }
  };
}

export function text(v: unknown, max: number, name: string): string {
  if (typeof v !== 'string') throw new Fail(400, 'bad', `${name} must be text`);
  return v.slice(0, max);
}

/**
 * Ask a chat model for JSON that fits a schema, check it in code, and retry once.
 * `check` returns the cleaned value, or null when the reply can't be used.
 */
export async function chatJson<T>(o: {
  model: 'sarvam-105b' | 'sarvam-105b-conversations';
  system: string;
  user: string;
  name: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  check: (v: any) => T | null;
}): Promise<T> {
  // On sarvam-105b, json_schema mode returned placeholder values ("..." or "") instead of content
  // (tested live, 25 Dec 2026). So that model gets the schema in the prompt, and code checks the reply.
  const strict = o.model !== 'sarvam-105b';
  const system = strict ? o.system : `${o.system}\nReply with only one JSON object that fits this JSON Schema, with real content in every field:\n${JSON.stringify(o.schema)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await sarvam().chat.completionsV2({
      model: o.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: o.user },
      ],
      temperature: attempt ? 0.1 : 0.3,
      // Its thinking counts against max_tokens: with too little room the answer itself came back empty.
      max_tokens: strict ? o.maxTokens : Math.max(o.maxTokens, 8000),
      // The conversations model never reasons. On sarvam-105b a little thinking helps pick key points.
      ...(strict ? { response_format: { type: 'json_schema' as const, json_schema: { name: o.name, schema: o.schema, strict: true } } } : { reasoning_effort: 'low' as const }),
      stream: false,
    });
    const value = parseJson(r.choices?.[0]?.message?.content);
    const ok = value === undefined || hasPlaceholder(value) ? null : o.check(value);
    if (ok !== null) return ok;
  }
  throw new Fail(502, 'answer', 'The reply did not fit the expected shape');
}

/**
 * True when the reply looks like a model's template filler: any text that is only dots, or every text
 * empty. A single empty string can be a real answer ("nothing fits"), so that alone is fine.
 */
export function hasPlaceholder(v: unknown): boolean {
  const all: string[] = [];
  const walk = (x: unknown) => { if (typeof x === 'string') all.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(v);
  return all.some((s) => /^\s*[.…]{2,}\s*$/.test(s)) || (all.length > 0 && all.every((s) => !s.trim()));
}

export function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return undefined;
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) return undefined;
  try {
    return JSON.parse(raw.slice(a, b + 1));
  } catch {
    return undefined;
  }
}
