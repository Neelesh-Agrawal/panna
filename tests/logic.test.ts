import { describe, expect, it, vi } from 'vitest';
import { splitSentences } from '../src/books/sentences';
import { buildChapters, isChapterHeading } from '../src/books/chapters';
import { looksGarbled, toBlocks } from '../src/books/pdf';
import { findNumber } from '../src/books/numbers';
import { detectLang } from '../src/books/lang';
import { parseIntent, yesNo } from '../src/engine/intents';
import { dayFrom, isDue, schedule } from '../src/memory/leitner';
import { checkQuote } from '../src/memory/quotecheck';
import { presses } from '../src/engine/pocket';
import { encodeWav, prepare } from '../src/engine/wav';

describe('sentences', () => {
  it('splits English and keeps abbreviations, initials and decimals whole', () => {
    expect(splitSentences('Mr. Rao paid 3.5 rupees. He left! Did J. K. Sen know?')).toEqual(['Mr. Rao paid 3.5 rupees.', 'He left!', 'Did J. K. Sen know?']);
  });
  it('splits Hindi at the danda', () => {
    expect(splitSentences('राधा घर गई। माँ ने पूछा, कहाँ थी? वह चुप रही।')).toHaveLength(3);
  });
  it('keeps speech with its speaker', () => {
    expect(splitSentences('"Stop!" she said. He stopped.')).toEqual(['"Stop!" she said.', 'He stopped.']);
  });
  it('cuts very long sentences without losing a word', () => {
    const long = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ') + '.';
    const parts = splitSentences(long);
    expect(parts.every((p) => p.length <= 380)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });
});

describe('chapters', () => {
  it.each(['Chapter 6', 'CHAPTER VI. The Lamp', 'अध्याय ६', 'पाठ 3: बारिश', 'அத்தியாயம் 6', 'అధ్యాయం 6', 'Chapter Twelve'])('finds %s', (s) => expect(isChapterHeading(s)).toBe(true));
  it.each(['Part of the reason was simple.', 'भाग गया वह लड़का', 'Lesson learned'])('ignores %s', (s) => expect(isChapterHeading(s)).toBe(false));
  it('joins a chapter number with the name under it and skips a contents list', () => {
    const { chapters, found } = buildChapters([
      { text: 'Chapter 1' }, { text: 'Chapter 2' }, { text: 'Chapter 1' }, { text: 'The Lamp' }, { text: 'It was dark. She lit it.' },
      { text: 'Chapter 2' }, { text: 'The Road' }, { text: 'They walked.' },
    ], 'Book');
    expect(found).toBe(true);
    expect(chapters.map((c) => c.title)).toEqual(['Chapter 1: The Lamp', 'Chapter 2: The Road']);
    expect(chapters[0].sentences.map((s) => s.t)).toEqual(['It was dark.', 'She lit it.']);
  });
  it('makes one long chapter when there are no headings', () => {
    const r = buildChapters([{ text: 'Only words here.' }], 'Notes');
    expect(r.found).toBe(false);
    expect(r.chapters).toHaveLength(1);
  });
});

it('reads numbers in words and in native digits', () => {
  const said: [string, number][] = [['chapter six', 6], ['अध्याय छह', 6], ['अध्याय १२', 12], ['chapter twenty one', 21], ['அத்தியாயம் ௬', 6], ['speed 1.5', 1.5], ['ஆறு', 6], ['pandrah minute', 15]];
  for (const [s, n] of said) expect(findNumber(s), s).toBe(n);
});

it('tells languages apart, including Marathi from Hindi', () => {
  expect(detectLang('The lamp was small.')).toBe('en-IN');
  expect(detectLang('वह घर गया और सो गया।')).toBe('hi-IN');
  expect(detectLang('तो घरी गेला आणि झोपला. ती म्हणाली, काय झाले?')).toBe('mr-IN');
  expect(detectLang('அவள் வீட்டிற்குச் சென்றாள்.')).toBe('ta-IN');
});

describe('commands', () => {
  const cases: [string, object][] = [
    ['ruko', { name: 'pause' }], ['Stop.', { name: 'pause' }], ['रुको', { name: 'pause' }], ['நிறுத்து', { name: 'pause' }],
    ['chalo', { name: 'resume' }], ['aage padho', { name: 'resume' }], ['please continue', { name: 'resume' }], ['आगे पढ़ो', { name: 'resume' }],
    ['chapter 6 pe jao', { name: 'chapter', n: 6 }], ['go to chapter six', { name: 'chapter', n: 6 }], ['अध्याय छह', { name: 'chapter', n: 6 }],
    ['அத்தியாயம் 6', { name: 'chapter', n: 6 }], ['अध्याय 6 पर चलो', { name: 'chapter', n: 6 }], ['next chapter', { name: 'chapter', step: 1 }], ['pichhla chapter', { name: 'chapter', step: -1 }],
    ['phir se padho', { name: 'back' }], ['repeat that', { name: 'back' }], ['pichhla sentence', { name: 'back' }],
    ['thoda dheere', { name: 'slower' }], ['faster', { name: 'faster' }], ['speed 1.5', { name: 'speed', n: 1.5 }],
    ['photosynthesis ka matlab kya hai?', { name: 'meaning', word: 'photosynthesis' }], ['what does ephemeral mean?', { name: 'meaning', word: 'ephemeral' }],
    ['प्रकाश संश्लेषण का मतलब?', { name: 'meaning', word: 'प्रकाश संश्लेषण' }], ['what does this mean', { name: 'explain' }],
    ['ye samjhao', { name: 'explain' }], ['explain this simply', { name: 'explain' }], ['example do', { name: 'explain' }],
    ['Riya ne aisa kyun kiya?', { name: 'question' }], ['who is Darcy?', { name: 'question' }], ['why did he stop?', { name: 'question' }], ['what happens in chapter 6?', { name: 'question' }],
    ['ise save karo', { name: 'save' }], ['save this', { name: 'save' }], ['highlight this', { name: 'save' }], ['इसे सेव करो', { name: 'save' }],
    ['ye yaad rakhna hai', { name: 'remember' }], ['help me remember this', { name: 'remember' }], ['kal yaad dilana', { name: 'remember' }],
    ['main kahan tha?', { name: 'recap' }], ['recap', { name: 'recap' }], ['मैं कहाँ थी', { name: 'recap' }],
    ['test me', { name: 'tellback' }], ['main batata hoon kya samjha', { name: 'tellback' }],
    ['elephant ki spelling?', { name: 'spell', word: 'elephant' }], ['spell beautiful', { name: 'spell', word: 'beautiful' }],
    ['is chapter ko Hindi mein padho', { name: 'translate', lang: 'hi-IN' }], ['read this in Tamil', { name: 'translate', lang: 'ta-IN' }], ['original', { name: 'original' }],
    ['add a note', { name: 'note' }], ['note this down', { name: 'note' }], ['नोट लिखो', { name: 'note' }], ['ek note', { name: 'note' }],
    ['pocket mode', { name: 'pocket' }], ['jeb mein', { name: 'pocket' }], ['पॉकेट मोड', { name: 'pocket' }], ['exit pocket mode', { name: 'pocket' }],
    ['aaj kitna padha?', { name: 'habit' }], ['sleep timer 30 minutes', { name: 'sleep', n: 30 }], ['open the lamp', { name: 'open', word: 'the lamp' }],
  ];
  it.each(cases)('%s', (said, want) => expect(parseIntent(said)).toEqual(want));
  it('leaves unclear speech for Prism', () => expect(parseIntent('the weather and some onions')).toBeNull());
  it('hears yes and no', () => {
    expect(['haan', 'Yes.', 'जी हाँ', 'yes do it'].map(yesNo)).toEqual([true, true, true, true]);
    expect(['nahi', 'No, thanks', 'इल्लै नहीं'].map(yesNo)).toEqual([false, false, false]);
    expect(yesNo('chapter 6')).toBeNull();
  });
});

describe('remembering', () => {
  const now = new Date(2026, 11, 27, 23, 50).getTime();
  it('brings cards back after 1, 3, 7 and 21 days, then retires them', () => {
    let c = { box: 0, due: dayFrom(now, 1) } as ReturnType<typeof schedule>;
    const gaps: number[] = [];
    for (let i = 0; i < 3; i++) { c = schedule(c, 'yes', now); gaps.push(Math.round((c.due - dayFrom(now, 0)) / 864e5)); }
    expect(gaps).toEqual([3, 7, 21]);
    expect(schedule(c, 'yes', now).done).toBe(true);
  });
  it('sends a wrong answer back to day 1, due the next calendar day', () => {
    const c = schedule({ box: 3, due: 0 }, 'no', now);
    expect(c.box).toBe(0);
    expect(isDue(c, now)).toBe(false);
    expect(isDue(c, new Date(2026, 11, 28, 6).getTime())).toBe(true);
  });
  it('keeps only quotes the reader really said', () => {
    const said = 'Um, Meera found the old lamp, and she kept it. वह दीया छोटा था।';
    expect(checkQuote('"found the old lamp"', said)).toBe('found the old lamp');
    expect(checkQuote('वह दीया छोटा था', said)).toBe('वह दीया छोटा था');
    expect(checkQuote('found a golden lamp', said)).toBeNull();
    expect(checkQuote('ound the old', said)).toBeNull();
    expect(checkQuote('lamp', said)).toBeNull();
  });
});

describe('PDF pages', () => {
  const line = (text: string, y: number, size = 10) => ({ text, x: 20, right: 300, y, size });
  it('leaves out headers and page numbers even when they are drawn last', () => {
    const page = (n: number) => [line(`Words of page ${n} go here.`, 500), line('And some more follow them.', 480), line('The Well', 600, 8), line(`${n}`, 20, 8)];
    expect(toBlocks([1, 2, 3, 4].map(page)).blocks.map((b) => b.text).join(' ')).not.toMatch(/The Well|\b\d\b(?! go)/);
  });
  it('joins a chapter name that runs over two lines', () => {
    const { blocks } = toBlocks([[line('Chapter 1: The', 600, 20), line('Empty Well', 574, 20), line('It was dry all that summer and long after.', 500), line('Nobody came to it now.', 486), line('The rope had gone.', 472)]]);
    expect(blocks[0]).toEqual({ text: 'Chapter 1: The Empty Well', heading: true });
  });
  it('notices Hindi that has lost its joined letters', () => {
    expect(looksGarbled('\u0905\u0000\u093e\u092f 1 '.repeat(5))).toBe(true);
    expect(looksGarbled('\u0905\u0927\u094d\u092f\u093e\u092f 1 '.repeat(5))).toBe(false);
  });
});

describe('earphone presses in pocket mode', () => {
  it('tells one press from two, and waits only for the gap', () => {
    vi.useFakeTimers();
    const got: string[] = [];
    const press = presses(() => got.push('one'), () => got.push('two'), 450);
    press(); vi.advanceTimersByTime(449); expect(got).toEqual([]);
    vi.advanceTimersByTime(1); expect(got).toEqual(['one']);
    press(); vi.advanceTimersByTime(200); press(); expect(got).toEqual(['one', 'two']);
    vi.advanceTimersByTime(1000); expect(got).toEqual(['one', 'two']);
    press(); press(); press(); vi.advanceTimersByTime(500); expect(got).toEqual(['one', 'two', 'two', 'one']);
    vi.useRealTimers();
  });
});

describe('voice recordings for cloning', () => {
  const rate = 16_000;
  const tone = (s: number, amp: number) => Float32Array.from({ length: Math.round(s * rate) }, (_, i) => amp * Math.sin(i / 8));
  const join = (...xs: Float32Array[]) => { const o = new Float32Array(xs.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of xs) { o.set(x, i); i += x.length; } return o; };
  it('trims the quiet at both ends and measures the speech', () => {
    const r = prepare(join(tone(2, 0), tone(10, 0.4), tone(3, 0)), rate);
    expect(r.speech).toBeGreaterThan(9.5);
    expect(r.speech).toBeLessThan(10.5);
    expect(r.samples.length / rate).toBeGreaterThan(10);
    expect(r.samples.length / rate).toBeLessThan(11);
  });
  it('keeps at most fifteen seconds', () => expect(prepare(tone(22, 0.4), rate).samples.length / rate).toBeLessThanOrEqual(15));
  it('finds nothing in silence', () => expect(prepare(tone(5, 0), rate).speech).toBe(0));
  it('writes 16-bit mono WAV', async () => {
    const b = encodeWav(tone(1, 0.5), rate);
    const v = new DataView(await b.arrayBuffer());
    expect(b.type).toBe('audio/wav');
    expect(b.size).toBe(44 + rate * 2);
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe('RIFF');
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(rate);
    expect(v.getUint16(34, true)).toBe(16);
  });
});
