/** Digits and spoken numbers in the 11 languages, enough for chapters, minutes and speeds. */

const ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (d) => {
    const c = d.codePointAt(0)!;
    const z = ZEROS.find((zero) => c >= zero && c < zero + 10);
    return z === undefined ? d : String(c - z);
  });
}

const list = (s: string) => s.split(' ');
const FROM_ONE: string[][] = [
  list('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'),
  list('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'),
  list('ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees'),
  list('pehla doosra teesra chautha paanchva chhatha saatva aathva nauva dasva'),
  list('एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस'),
  list('पहला दूसरा तीसरा चौथा पाँचवाँ छठा सातवाँ आठवाँ नौवाँ दसवाँ'),
  list('एक दोन तीन चार पाच सहा सात आठ नऊ दहा'),
  list('এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ'),
  list('એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ'),
  list('ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು ಹತ್ತು'),
  list('ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ് എട്ട് ഒമ്പത് പത്ത്'),
  list('ଏକ ଦୁଇ ତିନି ଚାରି ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ ଦଶ'),
  list('ਇੱਕ ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਛੇ ਸੱਤ ਅੱਠ ਨੌਂ ਦਸ'),
  list('ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து'),
  list('ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది'),
];
const EXTRA: Record<string, number> = {
  zero: 0, thirty: 30, forty: 40, fifty: 50, sixty: 60, tees: 30, chalis: 40, pachas: 50, तीस: 30, चालीस: 40, पचास: 50,
  panch: 5, paanchwa: 5, chhe: 6, che: 6, chhah: 6, cheh: 6, chaar: 4, dus: 10, pehle: 1, pahla: 1, dusra: 2, tisra: 3,
  पांच: 5, पाँचवां: 5, पांचवां: 5, छः: 6, छे: 6, पहले: 1, दूसरे: 2, तीसरे: 3, चौथे: 4, पंद्रा: 15,
};
const WORDS = new Map<string, number>(Object.entries(EXTRA).map(([k, v]) => [k.normalize('NFC'), v]));
for (const l of FROM_ONE) l.forEach((w, i) => { const k = w.normalize('NFC'); if (!WORDS.has(k)) WORDS.set(k, i + 1); });

/** Roman numerals count only when the caller expects one, as in "Chapter IV". */
export function roman(s: string): number | null {
  if (!/^(?=[ivxl])(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})$/i.test(s)) return null;
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  const c = [...s.toLowerCase()].map((k) => v[k]);
  return c.reduce((sum, n, i) => sum + (n < (c[i + 1] ?? 0) ? -n : n), 0);
}

export function wordNumber(token: string): number | null {
  const t = asciiDigits(token.normalize('NFC').toLowerCase());
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return WORDS.get(t) ?? null;
}

/** The first number in a phrase: "chapter twenty one" is 21, "अध्याय ६" is 6. */
export function findNumber(phrase: string): number | null {
  const tokens = asciiDigits(phrase.normalize('NFC').toLowerCase()).split(/[^\p{L}\p{M}\p{N}.]+/u).map((t) => t.replace(/^\.+|\.+$/g, '')).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const n = wordNumber(tokens[i]);
    if (n === null) continue;
    const next = tokens[i + 1] ? wordNumber(tokens[i + 1]) : null;
    if (n >= 20 && n % 10 === 0 && next !== null && next > 0 && next < 10 && !/\d/.test(tokens[i])) return n + next;
    return n;
  }
  return null;
}
