import { Fail, isMock, route, sarvam, text } from '../server/sarvam.js';

/** Sarvam Prism picks from fixed options and says how sure it is. */

const INTENTS: Record<string, string> = {
  pause: 'Stop, pause or wait',
  resume: 'Continue or start reading',
  next: 'Skip ahead to the next sentence',
  back: 'Repeat or go back a little',
  chapter: 'Go to another chapter or part of the book',
  faster: 'Read faster',
  slower: 'Read slower',
  meaning: 'Asks what a word or phrase means',
  explain: 'Wants the current part explained more simply, or an example',
  question: 'Asks something about the book, its people, events or ideas',
  save: 'Save, bookmark or highlight this sentence',
  remember: 'Wants help remembering this, or a reminder about it on a later day',
  recap: 'Asks where they were or what happened so far',
  tellback: 'Wants to be tested or to tell back what they understood',
  spell: 'Asks how a word is spelled',
  translate: 'Wants the book read in another language',
  library: 'Wants to see or change books',
  scan: 'Wants to photograph or scan a page',
  review: 'Wants to go over the things they are remembering',
  help: 'Asks what they can say or do',
  note: 'Wants to add their own spoken note or thought about this line',
  pocket: 'Wants to put the phone in their pocket and use only earphones, or to leave that mode',
  other: 'Noise, talking to someone else, or none of these',
};

export const POST = route(async (request) => {
  const b = await request.json();

  if (b.kind === 'intent') {
    const said = text(b.said, 1000, 'said');
    if (isMock()) return Response.json({ intent: said.includes('?') ? 'question' : 'other', p: 0.7 });
    const r = await sarvam().decisions.create({
      model: 'sarvam-prism',
      state: { setting: 'A person listening to a book being read aloud spoke to the reading app.', book: text(b.title ?? '', 200, 'title'), said },
      questions: { intent: { type: 'choice', instructions: 'What does the listener want?', criteria: INTENTS } },
    });
    const a = r.answers.intent as { choice?: string; probabilities?: Record<string, number> } | undefined;
    if (!a?.choice || !Object.hasOwn(INTENTS, a.choice)) throw new Fail(502, 'answer');
    return Response.json({ intent: a.choice, p: a.probabilities?.[a.choice] ?? 0 });
  }

  if (b.kind === 'points') {
    const said = text(b.said, 8000, 'said');
    const points: string[] = (Array.isArray(b.points) ? b.points : []).slice(0, 6).map((p: unknown) => text(p, 400, 'point'));
    if (!points.length) throw new Fail(400, 'bad');
    if (isMock()) return Response.json({ results: points.map((_, i) => ({ mark: i === points.length - 1 ? 'missed' : 'covered', p: 0.9 })) });
    const r = await sarvam().decisions.create({
      model: 'sarvam-prism',
      state: { task: 'A reader told back, from memory and in their own words, what a part of a book was about. They may use any language or mix languages.', reader_said: said },
      questions: Object.fromEntries(points.map((p, i) => [`p${i}`, {
        type: 'choice' as const,
        instructions: `Did the reader mention this point, in any wording or language? Point: ${p}`,
        criteria: { covered: 'They clearly said this, in their own words', partly: 'They said part of it, or something close to it', missed: 'They left it out or got it wrong' },
      }])),
    });
    return Response.json({ results: points.map((_, i) => mark(r.answers[`p${i}`], ['covered', 'partly', 'missed'], 'partly')) });
  }

  if (b.kind === 'recall') {
    const said = text(b.said, 3000, 'said');
    if (isMock()) return Response.json({ mark: 'yes', p: 0.9 });
    const r = await sarvam().decisions.create({
      model: 'sarvam-prism',
      state: { question: text(b.question, 500, 'question'), passage_from_book: text(b.passage, 2000, 'passage'), reader_answered: said },
      questions: { match: {
        type: 'choice',
        instructions: 'Did the reader remember what the passage says? Any wording or language is fine.',
        criteria: { yes: 'The answer has the main idea of the passage', partly: 'The answer has some of it', no: 'The answer is wrong, unrelated, or they said they forgot' },
      } },
    });
    return Response.json(mark(r.answers.match, ['yes', 'partly', 'no'], 'partly'));
  }
  throw new Fail(400, 'bad');
});

/** When Prism itself is unsure, use the middle mark instead of pretending. */
function mark(a: unknown, allowed: string[], unsure: string) {
  const x = a as { choice?: string; probabilities?: Record<string, number> } | undefined;
  if (!x?.choice || !allowed.includes(x.choice)) throw new Fail(502, 'answer');
  const p = x.probabilities?.[x.choice] ?? 0;
  return { mark: p < 0.5 ? unsure : x.choice, p };
}
