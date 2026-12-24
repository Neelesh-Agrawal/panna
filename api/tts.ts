import { Fail, isMock, route, sarvam, text } from '../server/sarvam.js';
import { isLang } from '../server/langs.js';
import { hum } from '../server/mock.js';

/** One sentence in, one MP3 out. Speed is applied in the player, so one recording serves every speed. */
export const POST = route(async (request) => {
  const b = await request.json();
  const said = text(b.text, 2500, 'text').trim();
  if (!said || !isLang(b.lang) || !/^[a-z_]{4,48}$/.test(b.speaker ?? '')) throw new Fail(400, 'bad');
  if (isMock()) return new Response(hum(said), { headers: { 'content-type': 'audio/wav' } });
  const r = await sarvam().textToSpeech.convert({
    text: said,
    language_code: b.lang,
    speaker: b.speaker,
    model: 'bulbul:v4-flash',
    speech_sample_rate: 24000,
    output_audio_codec: 'mp3',
    enable_preprocessing: true,
  });
  const audio = r.audios?.[0];
  if (!audio) throw new Fail(502, 'answer', 'No audio came back');
  return new Response(new Uint8Array(Buffer.from(audio, 'base64')), {
    headers: { 'content-type': 'audio/mpeg', 'x-panna-chars': String(said.length) },
  });
});
