import { Fail, isMock, route, sarvam } from '../server/sarvam.js';
import { isLang } from '../server/langs.js';

/**
 * A spoken note on a saved line, made into clean text with Sarvam Dictate: the "um"s, repeats and false
 * starts go, Hindi with English words stays as it was said, and the book's names come out spelled right.
 */
export const POST = route(async (request) => {
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof Blob) || file.size < 200) throw new Fail(400, 'bad', 'No recording');
  if (file.size > 4_000_000) throw new Fail(400, 'bad', 'Recording too large');
  const lang = String(form.get('lang') ?? '');
  let names: string[] = [];
  try {
    const k = JSON.parse(String(form.get('names') ?? '[]'));
    if (Array.isArray(k)) names = k.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 60)).slice(0, 20);
  } catch { /* names only help */ }
  if (isMock()) return Response.json({ text: 'This reminds me of my grandmother’s lamp.', transcript: 'um this reminds me of my my grandmother’s lamp', lang: 'en-IN' });
  const ext = file.type.includes('mp4') ? 'mp4' : file.type.includes('ogg') ? 'ogg' : 'webm';
  const r = await sarvam().dictate.transcribe({
    file: { data: Buffer.from(await file.arrayBuffer()), filename: `note.${ext}`, contentType: file.type.split(';')[0] || 'audio/webm' },
    language_code: (isLang(lang) ? lang : 'auto') as never,
    mode: 'codemix',
    style: { preset: 'clean' },
    ...(names.length ? { vocabulary: names.map((word) => ({ word })) } : {}),
  });
  return Response.json({ text: r.text?.trim() ?? '', transcript: r.transcript?.trim() ?? '', lang: r.language_code ?? null });
});
