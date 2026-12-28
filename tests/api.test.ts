import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * These run the real `sarvamai` SDK and catch what it sends, then answer with the shapes in Sarvam's docs.
 * They prove the requests are well formed. They do not prove the live API accepts them.
 */
type Sent = { url: string; method: string; headers: Headers; json: any; form: FormData | null };
let sent: Sent[] = [];
let reply: (s: Sent) => Response;

beforeEach(() => {
  sent = [];
  process.env.SARVAM_API_KEY = 'test-key';
  delete process.env.MOCK_SARVAM;
  vi.stubGlobal('fetch', async (input: any, init: any) => {
    const r = new Request(input, { ...init, duplex: 'half' });
    const type = r.headers.get('content-type') ?? '';
    const s: Sent = {
      url: r.url, method: r.method, headers: r.headers,
      json: type.includes('json') ? await r.clone().json().catch(() => null) : null,
      form: type.includes('multipart') ? await r.clone().formData() : null,
    };
    sent.push(s);
    return reply(s);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const post = (body: unknown) => new Request('http://localhost/api/x', { method: 'POST', body: JSON.stringify(body) });
const chat = (content: string) => Response.json({ id: 'c', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }] });

it('speaks with Bulbul v4 Flash and returns the audio itself', async () => {
  const { POST } = await import('../api/tts');
  reply = () => Response.json({ request_id: 'r', audios: [btoa('sound')] });
  const r = await POST(post({ text: 'नमस्ते।', lang: 'hi-IN', speaker: 'roopa_hi_narration' }));
  expect(await r.text()).toBe('sound');
  expect(r.headers.get('content-type')).toBe('audio/mpeg');
  expect(sent[0].url).toBe('https://api.sarvam.ai/text-to-speech');
  expect(sent[0].headers.get('api-subscription-key')).toBe('test-key');
  expect(sent[0].json).toMatchObject({ model: 'bulbul:v4-flash', language_code: 'hi-IN', speaker: 'roopa_hi_narration', output_audio_codec: 'mp3', speech_sample_rate: 24000 });
});

it('hears with Saaras v4 in code-mixed mode, with key terms', async () => {
  const { POST } = await import('../api/stt');
  reply = () => Response.json({ request_id: 'r', transcript: ' chapter 2 पे जाओ ', language_code: 'hi-IN' });
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(500)], { type: 'audio/webm;codecs=opus' }), 'v.webm');
  form.set('keyterms', JSON.stringify(['The Lamp', '']));
  const r = await POST(new Request('http://localhost/api/stt', { method: 'POST', body: form }));
  expect(await r.json()).toEqual({ text: 'chapter 2 पे जाओ', lang: 'hi-IN' });
  const f = sent[0].form!;
  expect(sent[0].url).toBe('https://api.sarvam.ai/speech-to-text');
  expect([f.get('model'), f.get('mode'), f.get('language_code')]).toEqual(['saaras:v4', 'codemix', 'unknown']);
  expect(String(f.getAll('keyterms'))).toContain('The Lamp');
  expect((f.get('file') as File).size).toBe(500);
});

it('answers from the book with the conversations model, and retries a reply that is not JSON', async () => {
  const { POST } = await import('../api/ask');
  let n = 0;
  reply = () => chat(n++ ? '{"answer":"She kept it for her **grandmother**.","in_book":true}' : 'Sure! She kept it.');
  const r = await POST(post({ kind: 'question', lang: 'en-IN', said: 'why?', sentence: 'She kept the lamp.', context: 'Meera found a lamp.', profile: 'child', title: 'T' }));
  expect(await r.json()).toEqual({ answer: 'She kept it for her grandmother.', inBook: true });
  expect(sent).toHaveLength(2);
  expect(sent[0].url).toBe('https://api.sarvam.ai/v2/chat/completions');
  expect(sent[0].json.model).toBe('sarvam-105b-conversations');
  expect(sent[0].json.response_format.type).toBe('json_schema');
});

it('drops key points that cite a sentence that is not there', async () => {
  const { POST } = await import('../api/think');
  reply = () => chat(JSON.stringify({ points: [{ point: 'a', sentence: 0 }, { point: 'b', sentence: 9 }, { point: 'c', sentence: 1 }, { point: 'c2', sentence: 1 }, { point: 'd', sentence: 2 }] }));
  const r = await POST(post({ kind: 'keypoints', lang: 'en-IN', sentences: ['x', 'y', 'z'] }));
  expect((await r.json()).points.map((p: any) => p.point)).toEqual(['a', 'c', 'd']);
  expect(sent[0].json.model).toBe('sarvam-105b');
  // json_schema mode on sarvam-105b returns placeholders, so the schema goes in the prompt instead.
  expect(sent[0].json.response_format).toBeUndefined();
  expect(sent[0].json.messages[0].content).toContain('"points"');
});

it('retries when sarvam-105b fills the JSON with placeholders', async () => {
  const { POST } = await import('../api/think');
  let n = 0;
  reply = () => chat(n++ ? JSON.stringify({ points: [{ point: 'Meera finds a lamp', sentence: 0 }, { point: 'It was her grandmother\'s', sentence: 1 }, { point: 'Her brother wants to sell it', sentence: 2 }] })
    : JSON.stringify({ points: [{ point: '...', sentence: 0 }, { point: '...', sentence: 1 }, { point: '...', sentence: 2 }] }));
  const r = await POST(post({ kind: 'keypoints', lang: 'en-IN', sentences: ['x', 'y', 'z'] }));
  expect((await r.json()).points[0].point).toBe('Meera finds a lamp');
  expect(sent).toHaveLength(2);
});

it('judges with Prism and does not pretend to be sure', async () => {
  const { POST } = await import('../api/decide');
  reply = () => Response.json({ model: 'sarvam-prism', usage: { input_tokens: 1, output_tokens: 0 }, answers: {
    p0: { type: 'choice', choice: 'covered', confidence: 0.9, probabilities: { covered: 0.95, partly: 0.04, missed: 0.01 } },
    p1: { type: 'choice', choice: 'missed', confidence: 0.1, probabilities: { covered: 0.3, partly: 0.3, missed: 0.4 } },
  } });
  const r = await POST(post({ kind: 'points', said: 'she found a lamp', points: ['found', 'kept'] }));
  expect((await r.json()).results.map((x: any) => x.mark)).toEqual(['covered', 'partly']);
  expect(sent[0].url).toBe('https://api.sarvam.ai/v2/systemone');
  expect(sent[0].json.model).toBe('sarvam-prism');
});

it('sends pages to Document AI and returns ordered blocks when the job is done', async () => {
  const { POST, GET } = await import('../api/scan');
  reply = (s) => s.url.endsWith('/parse') ? Response.json({ job_id: 'job_1234', status: 'pending', run_id: 'r' })
    : s.url.includes('/status') ? Response.json({ job_id: 'job_1234', status: 'completed', usage: {}, created_at: '', updated_at: '' })
    : Response.json({ job_id: 'job_1234', type: 'digitise', status: 'completed', usage: {}, documents: [{ filename: 'page-00.jpg', pages: [{ page_num: 1, blocks: [
      { text: 'two', layout_tag: 'paragraph', reading_order: 2, bbox_norm: [0, 0, 1, 1] }, { text: 'one', layout_tag: 'section-title', reading_order: 1 }] }] }] });
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(300)], { type: 'image/jpeg' }), 'p.jpg');
  form.set('lang', 'hi-IN');
  expect(await (await POST(new Request('http://localhost/api/scan', { method: 'POST', body: form }))).json()).toEqual({ job: 'job_1234' });
  const f = sent[0].form!;
  expect(sent[0].url).toBe('https://api.sarvam.ai/doc-ai/v1/job/parse');
  expect([f.get('model'), f.get('language'), f.get('output_format')]).toEqual(['sarvam-vision-v1', 'hi-IN', 'md']);
  const done = await (await GET(new Request('http://localhost/api/scan?job=job_1234'))).json();
  expect(done.pages[0].blocks.map((b: any) => b.text)).toEqual(['one', 'two']);
});

it('translates with Sarvam Translate', async () => {
  const { POST } = await import('../api/translate');
  reply = () => Response.json({ request_id: 'r', translated_text: 'வணக்கம்', source_language_code: 'en-IN' });
  expect(await (await POST(post({ text: 'Hello', from: 'en-IN', to: 'ta-IN' }))).json()).toEqual({ text: 'வணக்கம்' });
  expect(sent[0].json).toMatchObject({ model: 'sarvam-translate:v1', input: 'Hello', target_language_code: 'ta-IN' });
});

it.each([[402, 402, 'credits'], [403, 503, 'key'], [400, 400, 'bad']])('turns a %i from Sarvam into a plain reason', async (from, status, code) => {
  const { POST } = await import('../api/tts');
  reply = () => Response.json({ error: { message: 'x', code: 'x', request_id: 'r' } }, { status: from });
  const r = await POST(post({ text: 'Hi', lang: 'en-IN', speaker: 'shubh_en_audiobook' }));
  expect([r.status, (await r.json()).error]).toEqual([status, code]);
});

it('says so when there is no key, and refuses other sites', async () => {
  const { POST } = await import('../api/tts');
  delete process.env.SARVAM_API_KEY;
  const body = JSON.stringify({ text: 'Hi', lang: 'en-IN', speaker: 'shubh_en_audiobook' });
  expect((await (await POST(post(JSON.parse(body)))).json()).error).toBe('key');
  const other = new Request('http://localhost/api/tts', { method: 'POST', body, headers: { origin: 'https://evil.example', host: 'localhost' } });
  expect((await POST(other)).status).toBe(403);
});

it('reads a line in a loved one’s voice, sending the recording with it and saving nothing at Sarvam', async () => {
  const { POST } = await import('../api/clone');
  reply = () => Response.json({ request_id: 'r', audio_b64: btoa('cloned'), audio: btoa('cloned'), audio_duration: 2.1 });
  const form = new FormData();
  form.set('text', 'मीरा को एक लैंप मिला।'); form.set('lang', 'hi-IN');
  form.set('voice', new Blob([new Uint8Array(64_000)], { type: 'audio/wav' }), 'voice.wav');
  const r = await POST(new Request('http://localhost/api/clone', { method: 'POST', body: form }));
  expect(await r.text()).toBe('cloned');
  expect(r.headers.get('content-type')).toBe('audio/mpeg');
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toBe('https://api.sarvam.ai/voices/clone');
  const f = sent[0].form!;
  expect(f.get('text')).toBe('मीरा को एक लैंप मिला।');
  expect(f.get('language_code')).toBe('hi-IN');
  expect(f.get('output_audio_codec')).toBe('mp3');
  expect((f.get('ref_audio') as File).size).toBe(64_000);
  expect(f.get('voice_id')).toBeNull();
});

it('refuses a line with no usable voice recording, without calling Sarvam', async () => {
  const { POST } = await import('../api/clone');
  const form = new FormData();
  form.set('text', 'hello'); form.set('lang', 'en-IN');
  form.set('voice', new Blob([new Uint8Array(100)], { type: 'audio/wav' }), 'voice.wav');
  const r = await POST(new Request('http://localhost/api/clone', { method: 'POST', body: form }));
  expect(r.status).toBe(400);
  expect(sent).toHaveLength(0);
});

it('makes a spoken note into clean text with Sarvam Dictate, with the book\'s names', async () => {
  const { POST } = await import('../api/note');
  reply = () => Response.json({ request_id: 'r', model: 'dictate-v1', transcript: 'um this reminds me of of nani', text: 'This reminds me of Nani.', language_code: 'en-IN', corrections: [], usage: {} });
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(900)], { type: 'audio/webm;codecs=opus' }), 'note.webm');
  form.set('lang', 'en-IN'); form.set('names', JSON.stringify(['Meera', 'The Brass Lamp', '']));
  const r = await POST(new Request('http://localhost/api/note', { method: 'POST', body: form }));
  expect(await r.json()).toEqual({ text: 'This reminds me of Nani.', transcript: 'um this reminds me of of nani', lang: 'en-IN' });
  expect(sent[0].url).toContain('https://api.sarvam.ai/v2/dictate');
  const f = sent[0].form!;
  expect((f.get('file') as File).size).toBe(900);
  expect(f.get('mode')).toBe('codemix');
  expect(String(f.get('style'))).toContain('clean');
  expect(String(f.get('vocabulary'))).toContain('The Brass Lamp');
});
