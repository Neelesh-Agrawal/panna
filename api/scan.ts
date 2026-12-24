import { Fail, isMock, route, sarvam } from '../server/sarvam.js';
import { isLang } from '../server/langs.js';

/**
 * POST page photos to start a Document AI Parse job; GET ?job= to check on it.
 * The browser does the waiting, so no function has to stay open while pages are read.
 */
export const POST = route(async (request) => {
  const form = await request.formData();
  const files = form.getAll('file').filter((f): f is File => f instanceof Blob);
  if (!files.length || files.length > 10) throw new Fail(400, 'bad', 'Send 1 to 10 pages');
  if (files.some((f) => !['image/jpeg', 'image/png'].includes(f.type))) throw new Fail(400, 'bad', 'Pages must be JPEG or PNG');
  if (isMock()) return Response.json({ job: `mock-${files.length}` });
  const lang = form.get('lang');
  const job = await sarvam().docAi.parse({
    file: await Promise.all(files.map(async (f, i) => ({
      data: Buffer.from(await f.arrayBuffer()),
      filename: `page-${String(i).padStart(2, '0')}.${f.type === 'image/png' ? 'png' : 'jpg'}`,
      contentType: f.type,
    }))),
    model: 'sarvam-vision-v1',
    output_format: 'md',
    ...(isLang(lang) ? { language: lang } : {}),
    auto_orient: true,
  });
  return Response.json({ job: job.job_id });
});

export const GET = route(async (request) => {
  const id = new URL(request.url, 'http://x').searchParams.get('job') ?? '';
  if (!/^[\w-]{4,80}$/.test(id)) throw new Fail(400, 'bad');
  if (isMock()) {
    const n = Number(id.split('-')[1]) || 1;
    return Response.json({ status: 'done', pages: Array.from({ length: n }, (_, i) => ({ blocks: [
      { text: `Chapter ${i + 1}`, tag: 'section-title', box: [0.2, 0.08, 0.8, 0.13] },
      { text: 'Plants make their own food. They use sunlight, water and air to do it. This is called photosynthesis.', tag: 'paragraph', box: [0.1, 0.2, 0.9, 0.5] },
    ] })) });
  }
  const st = await sarvam().docAi.getStatus(id);
  if (st.status === 'failed' || st.status === 'rejected') return Response.json({ status: 'failed' });
  if (st.status !== 'completed' && st.status !== 'partially_completed') {
    return Response.json({ status: 'reading', done: st.usage?.pages_processed ?? 0, total: st.usage?.pages_total ?? 0 });
  }
  const r = await sarvam().docAi.getResults(id);
  if (r.type !== 'digitise') throw new Fail(502, 'answer');
  const docs = [...r.documents].sort((a, b) => (a.filename ?? '').localeCompare(b.filename ?? ''));
  return Response.json({
    status: 'done',
    pages: docs.flatMap((d) => (d.pages ?? []).map((p) => ({
      blocks: [...(p.blocks ?? [])]
        .sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
        .map((k) => ({ text: k.text ?? '', tag: k.layout_tag ?? 'paragraph', box: k.bbox_norm ?? null })),
    }))),
  });
});
