import { CHAPTER_WORDS } from '../books/chapters';
import { asciiDigits, findNumber } from '../books/numbers';
import type { Lang } from '../books/lang';

export type IntentName =
  | 'pause' | 'resume' | 'next' | 'back' | 'chapter' | 'faster' | 'slower' | 'speed' | 'meaning' | 'explain' | 'question'
  | 'save' | 'remember' | 'recap' | 'tellback' | 'spell' | 'translate' | 'original' | 'sleep' | 'library' | 'scan' | 'saved'
  | 'review' | 'settings' | 'help' | 'habit' | 'open' | 'pocket' | 'note' | 'other';

export interface Intent { name: IntentName; n?: number; word?: string; lang?: Lang; step?: 1 | -1 }

export const normal = (s: string) =>
  asciiDigits(s.normalize('NFC').toLowerCase()).replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}.\s]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

const FILLER = new Set(('please pls ok okay hey panna now just the a it me zara jara na ji yaar bhai abhi ab to toh do karo kar kijiye kariye dijiye karna ' +
  'here there kripya plz haan अभी अब ज़रा जरा ना जी यार कृपया करो कर दो कीजिए करिए दीजिए तो यहाँ यहां पन्ना ओके प्लीज़ प्लीज').split(' '));

const set = (s: string) => new Set(s.split('|').map((w) => w.trim().normalize('NFC')));
/** Short controls count only when they are the whole of what was said, so "why did he stop?" stays a question. */
const EXACT: [IntentName, Set<string>][] = [
  ['pause', set('stop|pause|wait|hold on|stop reading|ruko|ruk|ruk jao|ruko ruko|bas|band|thahro|रुको|रुक|रुक जाओ|रुकिए|बस|बंद|ठहरो|स्टॉप|थांब|थांबा|থামো|থামুন|થોભો|ઊભા રહો|ನಿಲ್ಲಿಸು|ನಿಲ್ಲಿಸಿ|നിർത്തൂ|നിർത്തുക|ବନ୍ଦ|ରୁହ|ਰੁਕੋ|நிறுத்து|நிறுத்துங்கள்|ఆపు|ఆపండి')],
  ['resume', set('continue|resume|play|start|go on|go|read|carry on|keep reading|keep going|start reading|read on|chalo|chalu|shuru|aage padho|aage badho|padho|padhte raho|jaari rakho|sunao|चलो|चालू|शुरू|आगे पढ़ो|आगे बढ़ो|पढ़ो|पढ़ते रहो|जारी रखो|सुनाओ|पुढे वाच|वाचा|চালিয়ে যাও|পড়ো|પડ|વાંચો|આગળ વાંચો|ಮುಂದುವರಿಸಿ|ಓದಿ|തുടരുക|വായിക്കൂ|ପଢ଼|ਪੜ੍ਹੋ|ਅੱਗੇ ਪੜ੍ਹੋ|தொடரு|படி|படிக்கவும்|కొనసాగించు|చదువు|చదవండి')],
  ['next', set('next|skip|next sentence|next one|skip this|aage|agla|agla sentence|agla vakya|आगे|अगला|अगला वाक्य|पुढे|পরের|পরবর্তী|આગળ|ಮುಂದೆ|അടുത്തത്|ପରବର୍ତ୍ତୀ|ਅੱਗੇ|அடுத்து|அடுத்தது|తర్వాత|తరువాత')],
  ['back', set('back|go back|repeat|repeat that|repeat this|again|say that again|say again|once more|previous|previous sentence|last sentence|read that again|read again|phir se|phir se padho|fir se|fir se padho|dobara|dobara padho|wapas|peeche|pichhla|pichla|pichhla sentence|pichla sentence|फिर से|फिर से पढ़ो|दोबारा|दोबारा पढ़ो|दुबारा|वापस|पीछे|पिछला|पिछला वाक्य|पुन्हा|আবার|ફરીથી|ಮತ್ತೆ|വീണ്ടും|ପୁଣି|ਫਿਰ ਤੋਂ|மீண்டும்|மறுபடியும்|మళ్ళీ|మళ్లీ')],
  ['save', set('save|save this|save that|save this line|save this sentence|highlight|highlight this|bookmark|bookmark this|mark this|ise save|ye save|yeh save|save this one|सेव|इसे सेव|यह सेव|ये सेव|सहेजो|जतन|সেভ|সংরক্ষণ|સેવ|સાચવો|ಉಳಿಸಿ|ಸೇವ್|സേവ്|സൂക്ഷിക്കുക|ସେଭ|ਸੇਵ|சேமி|சேவ்|సేవ్|భద్రపరచు')],
  ['faster', set('faster|speed up|read faster|go faster|quicker|tez|thoda tez|aur tez|jaldi|jaldi padho|tez padho|thoda tez padho|तेज़|तेज|थोड़ा तेज़|थोड़ा तेज|और तेज़|जल्दी|जल्दी पढ़ो|तेज़ पढ़ो')],
  ['slower', set('slower|slow down|slow|read slower|go slower|dheere|thoda dheere|aur dheere|dhire|thoda dhire|aaram se|dheere padho|thoda dheere padho|धीरे|थोड़ा धीरे|और धीरे|आराम से|धीरे पढ़ो|थोड़ा धीरे पढ़ो')],
  ['original', set('original|read the original|original language|original padho|asli|मूल|ओरिजिनल|असली')],
  ['library', set('library|my books|books|home|go home|show my books|meri kitaben|kitaben|kitab badlo|change book|लाइब्रेरी|मेरी किताबें|किताबें|होम')],
  ['scan', set('scan|scan page|scan a page|scan this page|take a photo|take photo|new page|next page|photo lo|page scan|panna scan|स्कैन|पेज स्कैन|फोटो लो|फ़ोटो लो|पन्ना स्कैन')],
  ['saved', set('saved|my saved|show saved|saved items|open saved|bookmarks|what did i save|मेरे सेव|सेव किया हुआ')],
  ['review', set('review|revise|revision|start review|what should i remember|what do i have to remember|dohrao|revision karao|दोहराओ|रिवीजन|दोहराना')],
  ['settings', set('settings|open settings|change settings|setting|सेटिंग|सेटिंग्स')],
  ['note', set('note|a note|add a note|make a note|take a note|write a note|note this|note this down|add note|my note|note likho|ek note|note karo|note likhna hai|नोट|नोट लिखो|नोट करो|एक नोट|नोट लिखना है')],
  ['pocket', set('pocket|pocket mode|pocket mode on|pocket mode off|leave pocket mode|exit pocket mode|stop pocket mode|in my pocket|jeb|jeb mein|jeb mode|pocket mein|पॉकेट|पॉकेट मोड|जेब|जेब में|पॉकेट में')],
  ['help', set('help|what can i say|what can i do|what can you do|commands|madad|kya bol sakta hoon|kya bol sakti hoon|main kya bolun|मदद|क्या बोल सकता हूँ|क्या बोल सकती हूँ|मैं क्या बोलूँ')],
];

const LANG_WORDS: [Lang, RegExp][] = [
  ['hi-IN', /\bhindi\b|हिंदी|हिन्दी/], ['en-IN', /\b(english|angrezi|angreji)\b|अंग्रेज़ी|अंग्रेजी|इंग्लिश/], ['bn-IN', /\b(bengali|bangla)\b|बंगाली|बांग्ला|বাংলা/],
  ['gu-IN', /\bgujarati\b|गुजराती|ગુજરાતી/], ['kn-IN', /\bkannada\b|कन्नड़|ಕನ್ನಡ/], ['ml-IN', /\bmalayalam\b|मलयालम|മലയാളം/], ['mr-IN', /\bmarathi\b|मराठी/],
  ['od-IN', /\b(odia|oriya)\b|उड़िया|ओड़िया|ଓଡ଼ିଆ/], ['pa-IN', /\bpunjabi\b|पंजाबी|ਪੰਜਾਬੀ/], ['ta-IN', /\btamil\b|तमिल|தமிழ/], ['te-IN', /\btelugu\b|तेलुगु|तेलुगू|తెలుగు/],
];
export const findLang = (s: string): Lang | undefined => LANG_WORDS.find(([, re]) => re.test(s.normalize('NFC').toLowerCase()))?.[0];

const THIS = /^(this|that|it|is|iska|ye|yeh|isko|uska|its|this line|this sentence|this word|इस|इसका|इसको|यह|ये|उसका|इस बात|is baat|is line|इस लाइन)$/;
const ASKS = /(?:^| )(what|whats|why|who|whos|whom|whose|when|where|which|how|did|does|is|are|was|were|can|could|kya|kyu|kyun|kyon|kaun|kisne|kisko|kab|kahan|kaise|kaisa|kitna|kitne|क्या|क्यों|क्यूँ|कौन|किसने|किसको|किसे|कब|कहाँ|कहां|कैसे|कैसा|कितना|कितने|काय|का|কেন|কে|কী|শું|શું|કેમ|કોણ|ಏಕೆ|ಯಾರು|ಏನು|എന്ത്|ആര്|എന്തുകൊണ്ട്|କିଏ|କାହିଁକି|କଣ|ਕੀ|ਕੌਣ|ਕਿਉਂ|யார்|ஏன்|என்ன|ఎవరు|ఎందుకు|ఏమిటి|ఏంటి)(?= |$)/;
const CHAPTER = new RegExp(`(?:^| )(?:${CHAPTER_WORDS}|chaptar|चैप्टर|adhyay|adhyaay|paath)(?= |$)`, 'iu');
const GO = /(?:^| )(go|jump|open|take|start|read|play|skip|jao|jaao|chalo|kholo|padho|sunao|lagao|le chalo|जाओ|चलो|खोलो|पढ़ो|सुनाओ|लगाओ|जाइए|செல்|போ|వెళ్ళు|వెళ్లు)(?= |$)/;

/** Rules for the common commands. Returns null when the words need Prism to decide. */
export function parseIntent(said: string): Intent | null {
  const s = normal(said);
  if (!s) return null;
  const has = (re: RegExp) => re.test(s);
  const bare = s.split(' ').filter((w) => !FILLER.has(w)).join(' ');
  for (const [name, words] of EXACT) if (words.has(s) || words.has(bare)) return { name };

  if (has(CHAPTER)) {
    if (has(/(?:^| )(next|agla|agle|अगला|अगले|पुढचा|पुढील|পরের|અગલું|આગલું|ಮುಂದಿನ|അടുത്ത|ਅਗਲਾ|அடுத்த|తదుపరి|తర్వాతి)(?= |$)/) && !has(ASKS)) return { name: 'chapter', step: 1 };
    if (has(/(?:^| )(previous|last|pichhla|pichla|pichhle|pichle|पिछला|पिछले|मागचा|আগের|પાછલું|ಹಿಂದಿನ|മുൻ|ਪਿਛਲਾ|முந்தைய|మునుపటి)(?= |$)/) && !has(ASKS)) return { name: 'chapter', step: -1 };
    const around = s.split(CHAPTER);
    const n = findNumber(around.at(-1) ?? '') ?? findNumber(around[0] ?? '');
    if (n !== null && Number.isInteger(n) && (has(GO) || !has(ASKS))) return { name: 'chapter', n };
  }
  if (has(/\b(test me|quiz me|let me tell|tell (it )?back|ask me (a )?questions?|check my understanding|mera test|main bata(ta|ti|un|oon|unga|ungi))\b|मेरा टेस्ट|मुझसे पूछो|मैं बता(ता|ती|ऊँ|ऊं|ऊँगा|ऊँगी)/)) return { name: 'tellback' };
  if (has(/\b(yaad (rakh|dila|kara)\w*|help me remember|remember (this|that)|remind me)\b|याद (रख|दिला|करा)/)) return { name: 'remember' };
  if (has(/\b(where was i|where were we|where did (i|we) (stop|leave)|recap|remind me what happened|story so far|what (has )?happened so far|(main|hum) kaha+n? (tha|thi|the)|ab tak kya hua)\b|(मैं|हम) कह(ाँ|ां) (था|थी|थे)|अब तक क्या हुआ/)) return { name: 'recap' };
  if (has(/\b(how (much|long) (did|have) i (read|listen\w*)|aaj kitna (padha|suna)|kitna padha)\b|(आज )?कितना (पढ़ा|सुना)/)) return { name: 'habit' };

  const spell = /(?:how (?:do|to) (?:you |i )?spell|spell(?:ing of)?|spellings?) (?:the word )?(.+)$/.exec(s)?.[1] ?? /^(.+?) (?:ki|ka|kee|की|का) (?:spelling|स्पेलिंग|वर्तनी|हिज्जे)/.exec(s)?.[1];
  if (spell) return { name: 'spell', word: spell.replace(/ (please|batao|bolo|bataiye|बताओ|बोलो|है|hai|kya hai|क्या है)$/g, '').trim() };
  if (has(/\b(spelling practice|practice spelling|spelling)\b|स्पेलिंग/)) return { name: 'spell' };

  const mean =
    /what(?: does| do| is|s)? (?:the )?(?:word )?(.+?) means?$/.exec(s)?.[1] ??
    /(?:meaning|definition) of (?:the )?(?:word )?(.+)$/.exec(s)?.[1] ?? /^define (.+)$/.exec(s)?.[1] ??
    /^(.+?) (?:ka|ke|का|के) (?:matlab|mtlb|arth|meaning|mean|मतलब|अर्थ|मीनिंग)(?: |$)/.exec(s)?.[1] ??
    /^(.+?) (?:mane|yaani|माने|यानी) (?:kya|क्या)/.exec(s)?.[1] ??
    /^(.+?) (?:என்றால் என்ன|అంటే ఏమిటి|అంటే ఏంటి|ಎಂದರೆ ಏನು|എന്നാൽ എന്ത്|মানে কী|মানে কি|એટલે શું|म्हणजे काय|ਦਾ ਮਤਲਬ|ମାନେ କଣ)/.exec(s)?.[1];
  if (mean) return THIS.test(mean) ? { name: 'explain' } : { name: 'meaning', word: mean };

  const lang = findLang(s);
  if (lang && has(/\b(read|translate|play|hear|listen|padho|padhiye|sunao|suno|mein|me|speak|change)\b|में|पढ़ो|सुनाओ|படி|చదువు/) && !has(/(?:^| )(why|who|kyun|kaun|क्यों|कौन)(?= |$)/) && s.split(' ').length <= 9) return { name: 'translate', lang };

  if (has(/\b(sleep( timer)?|stop (after|in)|minute\w* (baad|ke baad))\b|मिनट (के )?बाद|स्लीप/)) {
    const n = findNumber(s);
    return { name: 'sleep', n: n && n <= 180 ? n : 20 };
  }
  if (has(/\b(speed|raftaar)\b|स्पीड|रफ़्तार|गति/) && !has(ASKS)) {
    if (has(/\bnormal\b|नॉर्मल/)) return { name: 'speed', n: 1 };
    const n = findNumber(s);
    if (n !== null && n >= 0.5 && n <= 3) return { name: 'speed', n };
    if (has(/\b(kam|down|slow|ghatao)\b|कम|घटाओ/)) return { name: 'slower' };
    if (has(/\b(zyada|up|fast|badhao|tez)\b|ज़्यादा|बढ़ाओ|तेज/)) return { name: 'faster' };
  }
  if (has(/\b(explain|samjha\w*|samajh nahi\w*|simplif\w+|in simple words|(an |for )?example( do| dijiye| please)?$|didnt understand|dont understand|udaharan)\b|समझा|समझ नहीं|उदाहरण|আমাকে বোঝাও|বুঝিয়ে|સમજાવ|ವಿವರಿಸ|വിശദീകരി|ବୁଝା|ਸਮਝਾ|விளக்கு|வివరించ|వివరించ/)) return { name: 'explain' };
  if (has(/^(save|highlight|bookmark)\b|\b(ise|isko|ye|yeh|is line ko) (save|highlight)\b|(इसे|इसको|यह|ये) (सेव|save|हाइलाइट)/)) return { name: 'save' };
  const open = /^(?:open|kholo|खोलो) (.+)$/.exec(s)?.[1] ?? /^(.+?) (?:kholo|खोलो|open karo)$/.exec(s)?.[1];
  if (open && !has(ASKS)) return { name: 'open', word: open.replace(/^(the )?book /, '') };
  if (/[?？]\s*$/.test(said) || has(ASKS)) return { name: 'question' };
  return null;
}

const YES = set('yes|yeah|yep|yup|sure|ok|okay|right|correct|haan|han|haan ji|ha|ji|ji haan|bilkul|theek hai|thik hai|sahi|हाँ|हां|हा|जी|जी हाँ|जी हां|बिल्कुल|ठीक है|ठीक|सही|हो|হ্যাঁ|હા|ಹೌದು|അതെ|ହଁ|ਹਾਂ|ஆம்|ஆமாம்|అవును');
const NO = set('no|nope|nah|not now|later|nahi|nahin|na|mat|galat|rehne do|baad mein|नहीं|नही|ना|मत|गलत|रहने दो|बाद में|नको|না|ના|ಇಲ್ಲ|ഇല്ല|ନାହିଁ|ਨਹੀਂ|இல்லை|వద్దు|లేదు|కాదు');

export function yesNo(said: string): boolean | null {
  const s = normal(said);
  if (YES.has(s)) return true;
  if (NO.has(s)) return false;
  const first = s.split(' ')[0];
  if (s.split(' ').length <= 5) {
    if (NO.has(first) || s.split(' ').some((w) => /^(nahi|nahin|नहीं|नही)$/.test(w))) return false;
    if (YES.has(first)) return true;
  }
  return null;
}
