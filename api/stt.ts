import { Fail, isMock, route, sarvam } from '../server/sarvam.js';

/** A short recording (under 30 seconds) in, the words and the language out. */
export const POST = route(async (request) => {
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof Blob) || file.size < 200) throw new Fail(400, 'bad', 'No recording');
  if (file.size > 4_000_000) throw new Fail(400, 'bad', 'Recording too large');
  let keyterms: string[] = [];
  try {
    const k = JSON.parse(String(form.get('keyterms') ?? '[]'));
    if (Array.isArray(k)) keyterms = k.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 64)).slice(0, 50);
  } catch { /* key terms only help; carry on without them */ }
  if (isMock()) return Response.json({ text: 'save this', lang: 'en-IN' });
  const ext = file.type.includes('mp4') ? 'mp4' : file.type.includes('ogg') ? 'ogg' : 'webm';
  const r = await sarvam().speechToText.transcribe({
    file: { data: Buffer.from(await file.arrayBuffer()), filename: `voice.${ext}`, contentType: file.type.split(';')[0] || 'audio/webm' },
    model: 'saaras:v4',
    mode: 'codemix',
    language_code: 'unknown',
    ...(keyterms.length ? { keyterms } : {}),
  });
  return Response.json({ text: r.transcript?.trim() ?? '', lang: r.language_code ?? null });
});
