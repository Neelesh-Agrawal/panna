import { Fail, isMock, route, sarvam, text } from '../server/sarvam.js';
import { isLang } from '../server/langs.js';

export const POST = route(async (request) => {
  const b = await request.json();
  const input = text(b.text, 2000, 'text').trim();
  if (!input || !isLang(b.from) || !isLang(b.to) || b.from === b.to) throw new Fail(400, 'bad');
  if (isMock()) return Response.json({ text: `[${b.to.slice(0, 2)}] ${input}` });
  const r = await sarvam().text.translate({
    input, source_language_code: b.from, target_language_code: b.to, model: 'sarvam-translate:v1', mode: 'formal',
  });
  if (!r.translated_text) throw new Fail(502, 'answer');
  return Response.json({ text: r.translated_text });
});
