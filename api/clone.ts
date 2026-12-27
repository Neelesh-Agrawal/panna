import { Fail, isMock, route, sarvam, text } from '../server/sarvam.js';
import { isLang } from '../server/langs.js';
import { hum } from '../server/mock.js';

/**
 * One sentence read in a loved one's voice. The reader's phone keeps the recording and sends it with
 * each sentence (Sarvam's `ref_audio`), so no voice is ever saved in a Sarvam account.
 */
export const POST = route(async (request) => {
  const form = await request.formData();
  const said = text(form.get('text'), 1000, 'text').trim();
  const lang = String(form.get('lang') ?? '');
  const voice = form.get('voice');
  if (!said || !isLang(lang)) throw new Fail(400, 'bad');
  // 15 seconds of 16 kHz mono WAV is under 500 KB; Sarvam takes at most 10 MB and 15 seconds.
  if (!(voice instanceof Blob) || voice.size < 20_000 || voice.size > 2_000_000) throw new Fail(400, 'bad', 'No usable voice recording');
  if (isMock()) return new Response(hum(said), { headers: { 'content-type': 'audio/wav' } });
  const r = await sarvam().voiceCloning.convert({
    ref_audio: { data: Buffer.from(await voice.arrayBuffer()), filename: 'voice.wav', contentType: 'audio/wav' },
    text: said,
    language_code: lang as never,
    output_audio_codec: 'mp3',
    speech_sample_rate: 24000,
    remove_background_noise: true,
  });
  const audio = r.audio_b64 ?? r.audio;
  if (!audio) throw new Fail(502, 'answer', 'No audio came back');
  return new Response(new Uint8Array(Buffer.from(audio, 'base64')), {
    headers: { 'content-type': 'audio/mpeg', 'x-panna-chars': String(said.length) },
  });
});
