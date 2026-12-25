# Panna (पन्ना): build plan

**Read any book by listening. Stop it anytime to ask, explain or save. It helps you remember.**

This is the plan the building model follows. Read it fully before writing code. Background and competitors are in [RESEARCH.md](RESEARCH.md).

- **Hackathon:** Sarvam AI Year-End Hackathon. Track: **Read More Books** ("build something that helps people read more and remember it"). Backup track: Learn a New Skill.
- **Deadline:** building ends at **12 AM IST between 29 and 30 December 2026**. The 29th is the last day. Submit by 9 PM on the 29th.
- **Builder:** one person, travelling, working a few hours each night. Every night must end with something working, committed and pushed.

---

## 1. Who it is for

One reading engine with five **profiles**. A profile is a set of defaults (voice, speed, text size, how explanations are worded, which features are shown). It is **not** a separate app or a separate login.

| Profile | Who | What changes |
|---|---|---|
| **Listen only** (blind or low vision) | Uses TalkBack or VoiceOver; can't see the screen | Everything works by voice and headphone button after one tap. Every screen announces itself. Scan mode guides the camera with sound. Nothing depends on seeing |
| **Busy reader** | Loves books, no time; uses Audible | Audible-style player: chapters, speed, sleep timer, headphone controls. "Save this", "what does this word mean", "where was I" |
| **Child** (about 6–12) | Learning to read and spell | Simple explanations, a warm voice, big buttons, word meanings in Hindi, **spelling practice**. A parent sets it up |
| **Elderly** | Weak eyesight, not comfortable with apps | Slower voice, very large text, few buttons, the same voice commands |
| **Learns by listening** (dyslexia, finds reading hard) | Can see, but reading is hard | The sentence being read is highlighted in large, well-spaced text; read and listen together |

**Pitch (decided 25 Dec): "Walk, talk, listen."** Read any book with no typing and no screen: just listen and talk, in 11 Indian languages. What every profile shares is that the reader is busy or can't look at the screen: walking, commuting, cooking, low vision, tired eyes. The profiles are presets of that one idea, not separate audiences. There is no blind tester for the video, so the demo shows a commuter with earphones plus the Listen only profile working with the screen off.

The remaining build, night by night, is in section 7.

## 2. Languages

**Panna works in 11 languages: Hindi, English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu**, plus code-mixed speech such as Hinglish and Tanglish. These are the 11 languages Bulbul speaks, each with its own voices, so every feature (reading aloud, talking, answers) works in all of them.

| Part | Covers |
|---|---|
| Reading scanned pages (Document AI) | 22 Indian languages + English |
| Understanding speech (Saaras v4) | 22 Indian languages + English, detects the language automatically |
| Speaking (Bulbul v4 Flash) | **The 11 above**, so this sets the list |
| Answers and explanations (Sarvam 105B) | All 11 |
| Judging and intents (Prism) | English, 10 Indian languages and Hinglish. Less confident in Indian languages, so in those it confirms more often ("Did you mean …?") |

Rules:
- **Two language settings:** the *app language* (menus, prompts, explanations) and the *book language* (set per book, detected automatically). A Tamil child can read an English book and get explanations in Tamil.
- **Talk in any language at any time.** Saaras detects the language. Answers come in the language spoken.
- **Fast command rules** are written for Hindi, English and Hinglish, plus the most common words in each other language (stop, next, chapter, save, repeat). Anything else goes to Prism, then `sarvam-105b-conversations`, so other languages work without hand-written rules.
- **Menu text:** all UI strings live in `src/strings/<code>.ts`. Write English and Hindi by hand; generate the other 9 once with Sarvam Translate (a script in `scripts/translate-strings.ts`) and commit the results. Mark them "machine-translated, review needed" until a native speaker checks them.
- **Demo:** Hindi, English and one South Indian language (Tamil) on camera; a language list in the README.
- **Fonts:** bundle Noto Sans for every script (Devanagari, Bengali, Gujarati, Gurmukhi, Kannada, Malayalam, Odia, Tamil, Telugu).
- **Numbers and chapter names in each language:** "chapter 6", "अध्याय 6", "அத்தியாயம் 6", "అధ్యాయం 6", and so on. Understand native digits and spoken numbers.

## 3. Features

Priority: **Must** = needed for the demo. **Should** = include if Must is done. **Could** = only if time is left.

### 3.1 Add a book (Must)
- **Upload a PDF or EPUB.** Read the text in the browser: pdf.js for PDFs with a text layer, an EPUB reader (JSZip plus the EPUB's own table of contents) for EPUB. This costs nothing.
- **Scanned PDF or photos** (no text layer): send to Sarvam **Document AI** (`sarvam-vision-v1`, Parse, `output_format: "md"`, `language: "hi-IN"` or `"en-IN"`). Parse takes **at most 20 pages per request**, so split longer files into 20-page jobs.
- **Split into chapters:** use the EPUB table of contents or PDF outline when present. Otherwise use Markdown headings from Document AI. Otherwise detect chapter headings with simple rules ("Chapter 6", "अध्याय 6", "पाठ 6"), with `sarvam-105b` as a last resort.
- **Split into sentences:** Hindi ends with "।", English with ". ? !". Each sentence gets an ID; that ID is the unit for playback, highlighting, saving and "where was I".
- Store everything on the device in IndexedDB (Dexie): books, chapters, sentences, the reading position, cached audio, saved items, recall cards, profiles.

### 3.2 Scan a page (Must for Listen only)
- Opens the camera full screen. Speaks: "Put the page flat. Hold the phone about one foot above it."
- **Takes the photo automatically** when the picture stops moving for about 1 second (compare video frames). A beep, then "Got it, reading."
- **Checks the result:** using Document AI's text blocks and bounding boxes, if text touches an edge or there is very little text, it says what to fix ("The bottom is cut off. Move the phone down a little.") and tries again, at most 3 times. Then it reads what it has.
- A gallery option for a photo someone else took.
- Each scanned page is added to a "Scanned pages" book, so pages build up into a chapter.

### 3.3 Listen (Must)
- Reads sentence by sentence with **Bulbul v4 Flash** (`bulbul:v4-flash`), a Hindi or Hinglish persona voice (`*_hi_*` or `*_enhi_*`), and `language_code` set to `hi-IN` or `en-IN` for the book.
- **Generate audio just ahead of playback** (the current sentence plus the next 2–3), never the whole book. Cache audio in IndexedDB by sentence ID and voice, so replays are free. See the cost section.
- Play through an `<audio>` element so the **Media Session API** works: the lock screen shows the book and chapter; the **headphone play/pause button pauses**; next and previous move by sentence (or by paragraph, set in settings).
- Speed 0.75×–2× (Bulbul `pace`), sleep timer, skip back 15 seconds.
- **Free fallback:** if a Sarvam call fails or the credits run out, switch to the phone's own voice (Web Speech `speechSynthesis`) and say so once.
- The current sentence is highlighted and scrolled into view (important for the Learns by listening profile).

### 3.4 Talk to it (Must)
How to speak to it, everywhere:
- **Tap anywhere** on the player, press **Space**, or **press the headphone button**: reading pauses, a short rising tone plays, and the app listens.
- Speak. Recording stops after 1.2 seconds of silence (or a 15-second cap). Audio is recorded with MediaRecorder and sent to **Saaras v4** (`saaras:v4`, REST, under 30 seconds, `mode: "codemix"`, with `keyterms` set to the book title and the chapter's names).
- If nothing is said in 8 seconds, it resumes reading quietly.

**Understanding what was said:**
1. Fast rules in the browser first (commands below, in English, Hindi and Hinglish).
2. If no rule matches, ask **Sarvam Prism** (`sarvam-prism`, Decisions API) to pick one intent from the list, with probabilities. If the top answer is under 0.6, ask "Did you mean …?"
3. Questions and explanations go to `sarvam-105b-conversations` (fast). Larger tasks (summaries, chapter splitting, key points) go to `sarvam-105b`.

**Commands (each needs several everyday phrasings):**

| Intent | Examples |
|---|---|
| Pause / resume | "ruko", "stop", "chalo", "continue", "aage padho" |
| Go to chapter | "chapter 6 pe jao", "go to chapter six", "अध्याय छह" |
| Back / repeat | "phir se padho", "repeat that", "pichhla sentence" |
| Speed | "thoda dheere", "faster", "speed 1.5" |
| Word meaning | "photosynthesis ka matlab kya hai?", "what does ephemeral mean?" |
| Explain | "ye samjhao", "explain this simply", "example do" |
| Question about the book | "Riya ne aisa kyun kiya?", "who is Darcy?" |
| Save | "ise save karo", "save this", "highlight this" |
| Save to remember | "ye yaad rakhna hai", "help me remember this", "kal yaad dilana" |
| Where was I | "main kahan tha?", "recap" |
| Tell back | "test me", "main batata hoon kya samjha" |
| Spell (child) | "elephant ki spelling?", "spell beautiful" |

**Answers must come from the book.** For questions and explanations, send the current sentence, the surrounding paragraph and the current chapter (within the context limit), plus the profile ("explain for a 9-year-old"). The system prompt says: answer in 2–4 short spoken sentences, in the user's language, using only the book for facts about the book, and say "the book doesn't say" when it doesn't. For novels, use only text up to the current position (no spoilers). Answers are spoken with Bulbul, then reading resumes, or it asks "aage padhein?" (go on?).

### 3.5 Save and remember (Must)
- **"Save this"** saves the current sentence (or the last 2 if a sentence just ended), with the book, chapter and time. It confirms in a few words: "Saved."
- **"Help me remember this"** also creates a **recall card**: `sarvam-105b` writes one short question whose answer is that passage (strict JSON, checked by code).
- **Review:** cards come back 1, 3, 7 and 21 days later (Leitner boxes). On opening the app: "You have 3 things to remember today. Start?" The app asks the question; you answer by voice; **Prism** judges whether the answer matches the saved passage (yes, partly or no); correct answers move the card to a later box and wrong ones send it back to day 1.
- **"Remind me tomorrow"** schedules the card for the next day. **Must:** the in-app reminder when the app opens. **Could:** a web push notification sent by a daily Vercel cron.
- A "Saved" screen lists everything saved, grouped by book, and can play any item aloud.

### 3.6 Tell it back (Must; this is the key feature for the track)
- At the end of a chapter or scanned page, or when asked ("test me"), the app says: "Tell me in your own words what this part was about."
- You speak for up to 2 minutes. Use Saaras with MediaRecorder; for answers over 30 seconds, split into 25-second pieces, or use Realtime streaming if that is simpler.
- Beforehand, `sarvam-105b` picks **3–6 key points** from the part (strict JSON, each with a supporting sentence ID from the book). Cache them per chapter.
- **Prism** judges each key point against what you said: covered, partly or missed.
- Feedback, spoken and shown: "You remembered 4 of 5 points. You missed: …" Mention what you got right first, **quoting your own words**. **Code rejects any quote that is not actually in the transcript** (the same check as Awaaz Pariksha).
- Missed points automatically become recall cards for tomorrow.

### 3.7 Where was I (Should)
- On resume after more than 1 day, or when asked: a 2–3 sentence spoken recap of the last part read, from text up to the current position only.

### 3.8 Spelling practice (Should, Child profile)
- **"Spell X":** says the word, then the letters slowly in groups ("B-E-A … U-T-I … F-U-L"), then the word again, and a simple meaning in Hindi.
- **Practice:** the app says a word from the chapter; the child types it on a large keyboard; a wrong letter is shown and spoken gently. Saying the letters aloud is a bonus, because speech recognition confuses letters like B and D.
- Words for practice: longer or rarer words from the current chapter, or the child's saved words.

### 3.9 Hear any book in your language (Should)
- "Is chapter ko Hindi mein padho" (read this chapter in Hindi) or "read this in Tamil": translate the chapter sentence by sentence with **Sarvam Translate** (`sarvam-translate:v1`, 22 languages; use Mayura `mayura:v1` for a conversational tone in its 11 languages), then read it aloud in that language. Cache the translations.
- This lets a student hear an English textbook in Marathi, or a Hindi book in Telugu. It's a strong demo moment and something Audible and Speechify don't offer in Indian languages.
- "Original" switches back. Saved items keep both the original sentence and the translation.

### 3.10 Profiles and setup (Should)
- First run: "Who will use Panna?" with five big choices, also chosen by voice. It sets the defaults; everything can be changed later in Settings.
- Several profiles can live on one phone (for example a parent and a child), each with its own books, saved items and cards. Choosing a profile is a tap or saying its name. **No passwords or accounts for the hackathon.**
- Onboarding also asks the app language, by voice in any language ("Tamil", "தமிழ்") or from a list showing each language in its own script.

### 3.11 Reading habit (Could)
- Minutes listened today, a day streak, books finished. Spoken on request ("aaj kitna padha?", how much did I read today?).

---

## 4. Accessibility rules (from Awaaz Pariksha; must not be broken)

1. **After one tap, no other click is needed in the Listen only profile.** Browsers require one gesture before audio and microphone; after that, everything works by voice and the headphone button.
2. Every control has a clear text label for TalkBack; state changes are announced with `aria-live`; focus goes to the main control on every new screen.
3. Spoken prompts never contain the word "no" (the microphone hears the app's own voice). Don't listen while the app is speaking, except when the user taps or presses the headphone button.
4. Prompts are short and get shorter after the first two times.
5. Sounds mark state, in the soft paper-and-pencil style of section 4b: one sound for listening, one for saved, one for not understood. Each is distinct and short.
6. Light and dark themes, very large text option, and colour is never the only signal.
7. **Testing honesty:** say exactly what was tested with a scripted fake microphone and speaker, and what still needs a real phone, a real microphone and TalkBack.

---

## 4b. Design: rich, premium, subtle, and not "AI-looking"

The user's brief: the UI must be on point, rich, premium and subtle; it must not look like generic AI output; fonts and details should fit the idea; it must work on every screen size; and every state (error, alert, confirm and the rest) must be designed.

### The idea: a beautifully made book
Panna means "page". The app should feel like a well-printed book and a quiet reading room, not a tech product. Every design choice comes from paper, ink, margins, bookmarks and pencil notes.

- **Answers appear as margin notes,** like a teacher's pencil notes beside the text, not in chat bubbles. On a phone they slide up as a note card over the page.
- **Saved items are a ribbon bookmark,** and a saved sentence gets a thin ribbon mark in the margin.
- **The current sentence** gets a soft marigold underline that moves as it reads, like a finger following the line, not a loud highlight box.
- **"Where was I"** opens to a dog-eared page.
- **The listening indicator** is one thin ink line that moves with the voice, like a pen, not a glowing orb or spinner.

### Banned (makes things look AI-made or generic)
- Sparkle ✨ icons, robot or brain icons, "AI" badges, the words "AI-powered", "magic", "assistant" or "Copilot".
- Purple-to-blue gradients, neon glows, glassmorphism, blurred blobs, heavy drop shadows.
- Chat bubbles, typing dots, a "How can I help you today?" screen.
- Default component-library look (stock shadcn/Material cards), emoji as icons, stock illustrations, centred hero text with a gradient button.
- Inter/Roboto/system fonts as the brand.

The intelligence should feel invisible: the book simply answers.

### Type (the main source of character)
- **Reading text: a book serif.** *Tiro* (Tiro Devanagari Hindi, Tiro Bangla, Tiro Gurmukhi, Tiro Kannada, Tiro Tamil, Tiro Telugu) by John Hudson, with *Noto Serif* for Gujarati, Malayalam and Odia and *Source Serif 4* or *Literata* for English. Generous line height (1.6–1.75), 60–70 characters per line on wide screens.
- **Interface text: Anek**, a variable family by the Indian foundry Ek Type with versions for Latin, Devanagari, Bangla, Gujarati, Gurmukhi, Kannada, Malayalam, Odia, Tamil and Telugu, so all 11 languages share one interface voice.
- **Big titles** (book title, chapter number) in the serif at a large size and light weight, with tight letter spacing; chapter numbers can be large old-style numerals.
- Check each family on Google Fonts before use; self-host the files (subset per script) so they load fast and work offline.
- Fluid sizes with `clamp()`; body never below 17px on phones; the very large text option goes to about 28px and reflows the layout.

### Colour
- **Day (paper):** background warm paper `#F6F1E7`, surface `#FBF8F2`, ink `#1F1B16`, secondary ink `#5C544A`, hairlines `#E3DACB`.
- **Night (reading lamp):** background `#14120F`, surface `#1D1A16`, text `#EDE6D8`, secondary `#A79E8F`. Not pure black.
- **One accent: deep indigo ink** `#2F3E8F` (night `#9FAEF0`) for actions and focus. **Marigold** `#D9962B` only for the current-sentence underline and the ribbon.
- **State colours, muted and always with an icon and words** (never colour alone): success moss `#3F7D4E`, warning ochre `#B7791F`, error brick `#B4432F`, info indigo.
- All text meets WCAG 2.2 AA contrast (4.5:1; 3:1 for large text and controls), checked with a tool, in both themes.
- A very faint paper grain on the background (under 3% opacity, off in high-contrast mode).

### Shape, space and motion
- 8px spacing scale; wide margins; hairline 1px rules instead of boxes; corner radius 6–10px; shadows only for sheets and dialogs, soft and low.
- Custom line icons in one style (1.5px stroke, rounded ends): book, page, ribbon, pencil, headphones, mic, camera. Use one icon set (for example Phosphor or Lucide in "light") and redraw the 5 brand icons. No filled clip-art.
- Motion is quiet and purposeful: page-turn slide between chapters, the ribbon dropping on save, the pen line while listening, 150–250ms easing. Everything respects `prefers-reduced-motion`.
- Sound design matches: soft paper and pencil sounds instead of beeps, short and optional.

### Responsive layouts
| Screen | Layout |
|---|---|
| **Phone** portrait (360–430px) | One column. The page fills the screen; a fixed bottom bar with a large play/pause area (at least the lower third), speed and chapter; notes and menus open as bottom sheets |
| **Phone** landscape | The page left, controls on a slim right rail |
| **Tablet** (600–1024px) | The page plus a **margin column** for notes and saved marks, like an open book; the library as a side drawer |
| **Laptop and desktop** (1024px and up) | Three areas: library and chapters rail, the page in the centre at reading width, the margin notes on the right. Keyboard shortcuts shown on hover |
| **Large screens** (1440px and up) | Content stays at reading width and centred; the extra space is calm paper, not stretched UI |

- Touch targets at least 48×48px; nothing depends on hover.
- Safe areas (notches, gesture bar) respected; works at 200% browser zoom and with the phone's largest font setting.
- **Check these viewports with screenshots every night:** 360×800, 390×844, 412×915, 768×1024, 1024×768, 1280×800, 1440×900, 1920×1080, in both themes.

### Every state, designed
Each state has **a visual design, words to show, words to speak** (for the Listen only profile) and an `aria-live` announcement. Error messages say what happened, what to do, and offer one clear action, in plain words, with no error codes.

| Kind | States |
|---|---|
| **First run and permission** | Welcome; choose profile; choose language; a short explanation *before* the browser asks for the microphone, camera and notifications; what to do if a permission was refused (with steps for Chrome on Android) |
| **Empty** | No books yet; a book with no chapters found (shown as one long chapter, with a note); nothing saved; nothing to review today ("All caught up"); no search results |
| **Loading and progress** | Importing a book (page X of Y, cancel); reading a scan; waiting for the first audio (paper-coloured skeleton, under 1 second ideally); thinking about a question (pen line); translating a chapter (progress) |
| **Success** | Book added; saved (ribbon drops, "Saved", undo for 5 seconds); card remembered; chapter finished; book finished (a quiet celebration, no confetti) |
| **Confirm** | Delete a book; delete a saved item (prefer undo over confirm); clear a profile's data; stop a tell-back in the middle; switch profile while reading. Plain yes/cancel, the destructive one in brick colour, never the default |
| **Alerts and warnings** | "Did you mean …?" when unsure; menus machine-translated; credits running low (debug only); storage nearly full; a review is due; a long book will take a while to import |
| **Voice problems** | Didn't hear anything; didn't understand (with two example phrases); microphone blocked; no microphone found; the language isn't spoken by the voice yet (falls back to reading in English or the phone's voice) |
| **Camera and scan** | Camera blocked; page cut off (which side); too dark; blurry; no text found; three failed tries (read what was found) |
| **Files** | Unsupported type; too large; password-protected PDF; copy-protected EPUB (explain plainly that Audible and Kindle books can't be opened); corrupted file |
| **Network and service** | Offline (a calm banner; saved audio and books still work); reconnecting; Sarvam busy (retry automatically, then explain); credits used up (switch to the phone's voice and say so once); slow answer (after 3 seconds, "Still thinking…") |
| **Playback** | Audio blocked until a tap; headphones unplugged (pause); a phone call or another app took the audio (pause, then offer to resume); end of chapter; end of book |
| **Device** | Unsupported browser (no microphone recording): explain and suggest Chrome; installed as an app versus in the browser |

**Build a states gallery:** a hidden page (`/states`, behind `?dev=1`) that shows every component and every state above in both themes, so they can be reviewed and screenshotted in one place.

### Quality bar
- Every screen checked against this section before it's called done. If a screen looks like a template, redo it.
- Tested with TalkBack on Android and VoiceOver on iPhone, by keyboard alone on a laptop, and at 200% zoom.
- The user approves the look on night 1 (the player, in both themes, on a phone and a laptop) before the other screens are styled.

## 5. Architecture

```
Phone browser (PWA, installable)              Vercel serverless functions (/api)
────────────────────────────────              ──────────────────────────────────
React + Vite + TypeScript                     The Sarvam key stays here (SARVAM_API_KEY)
pdf.js, EPUB reader, camera                    /api/tts      → Bulbul v4 Flash
MediaRecorder → audio blob     ───────────▶   /api/stt      → Saaras v4
<audio> + Media Session API                    /api/ask      → sarvam-105b-conversations
IndexedDB (Dexie): books, audio cache,          /api/think    → sarvam-105b (key points, cards, chapters)
  saved items, cards, profiles                  /api/decide   → Sarvam Prism (intents, judging)
Rule-based intent parser                        /api/scan     → Document AI Parse (submit + poll)
Leitner scheduler                               /api/translate → Sarvam Translate / Mayura
```

- **SDK:** the official `sarvamai` npm package, latest version, on the server only. Read the key from `SARVAM_API_KEY`. Never put it in the browser or in git.
- **Before writing any Sarvam call:** read https://docs.sarvam.ai/api/developer-tools/build-with-ai.md and the endpoint's page (add `.md` to the URL). Model IDs: `saaras:v4`, `bulbul:v4-flash`, `sarvam-105b`, `sarvam-105b-conversations`, `sarvam-prism`, `sarvam-vision-v1`. Always set `model` explicitly.
- **Upload size:** Vercel functions accept about 4.5 MB per request. For large scans, either split pages in the browser (pdf-lib) into requests under 4 MB, or use Document AI's `POST /doc-ai/v1/job/upload` flow. Check which works on night 1.
- **Every AI reply is strict JSON, checked by code,** with one retry and then a fallback (rules, or "Sorry, I couldn't do that").
- **No database server and no login.** Everything stays on the device; this is also good for privacy, especially for children.
- **Tests:** Vitest for the parser, sentence splitter, chapter detector, scheduler, quote check and intent rules. A scripted voice harness (fake MediaRecorder output plus fake replies) for the main flows.

### Suggested folders
```
api/            tts.ts stt.ts ask.ts think.ts decide.ts scan.ts
src/
  app/          routes and screens: Library, Player, Scan, Saved, Review, TellBack, Spell, Settings, Onboarding
  engine/       player.ts (queue, prefetch, Media Session), listen.ts (tap → record → stt), intents.ts (rules + Prism)
  books/        pdf.ts epub.ts scan.ts chapters.ts sentences.ts
  memory/       saved.ts cards.ts leitner.ts tellback.ts quotecheck.ts
  profiles/     presets.ts
  db/           dexie.ts
  strings/      hi.ts en.ts
  ui/           components
tests/
```

---

## 6. Cost and credits (1,000 hackathon credits)

| Item | Price | Rough use |
|---|---|---|
| Bulbul v4 Flash | ₹2 per 1,000 characters | About ₹4 per page read aloud. **The largest cost** |
| Saaras v4 | ₹0.49 per minute | Commands of a few seconds each: very small |
| Sarvam 105B | ₹10 input, ₹25 output per 1M tokens | A chapter question costs a few paise |
| Prism | ₹4 per 1M input tokens | Almost nothing |
| Document AI Parse | ₹0.50 per page | Only scans |

Rules: never generate audio for the whole book; cache all audio; use short test pages during development (a stubbed `/api/tts` that returns a fixed clip, behind `MOCK_SARVAM=1`); show credits used in a hidden debug panel. Keep at least ₹300 for the demo recording and judges trying the live link.

---

## 7. Night-by-night build

Each night ends with: tests pass, **commit and push before midnight IST**, deploy to Vercel, and a leaderboard update by about 9 PM.

**Status on 25 Dec:** the first full version is built (everything in section 3 except voice cloning and hands-free pocket mode). It is public, deployed at https://panna-flax.vercel.app with the key set, and passes 9 of 9 live Sarvam checks. Menus are in all 11 languages. Two X posts and the first leaderboard update are in. What remains is proving it on real phones, the two features that set Panna apart, and the story.

### Night 2 (26 Dec): hands-free, and proven on a real phone
1. **Real phone check, first (user, 20 minutes, Android Chrome with earphones):** open the live link and use the Hindi sample: play, then tap and ask a question, save a line, tell it back, scan a printed page. Note anything that feels slow, wrong or unclear. Check the menus in Tamil and Malayalam for labels that overflow. Fix what is found before building anything new.
2. **Pocket mode (the main demo moment):** the phone is locked in a pocket and earphones do everything.
   - Play/pause on the earphones = pause and resume; next/previous = sentence forward and back (Media Session, already wired: test it with the screen off).
   - **Double-press play/pause = "I want to talk":** two pause/play actions within about 700 ms start listening. Test whether Chrome on Android keeps the microphone working with the screen off. If it does not, fall back to a Screen Wake Lock with a near-black "pocket screen" (screen on, dimmed, tap anywhere to talk), and say so honestly in the README.
   - A "pocket mode" switch in the player and in the Listen only profile; spoken confirmations stay very short.
   - A browser test with a fake Media Session and fake microphone; a real phone test by the user.
3. **Check tell-back judging with real Prism:** in the screenshots, one quoted sentence is used as evidence for three points. With live replies, make sure each covered point is supported by the reader's own words, and that weak matches count as "partly".
4. **Posts (up to 5 a day, 4 points each):** a 20–30 second screen recording of asking a question by voice and hearing the answer; a Tamil or Bengali clip showing the 11 languages; a short developer post on the sarvam-105b JSON-mode finding and the workaround.
5. **Product feedback form (10 points, once):** the sarvam-105b `json_schema` placeholder replies; the 60-a-minute translate limit when making 381 menu lines; anything found on the phone.
6. Commit and push before midnight IST; send a leaderboard update with what changed.

### Night 3 (27 Dec): read in a loved one's voice
- **Sarvam Instant Voice Cloning (7th product, +5 points):** a parent reads a 10–15 second passage in the app; Panna creates the voice (`POST /voices/create`, beta) and reads the child's book in it. Read https://docs.sarvam.ai/api/api-guides-tutorials/voice-cloning/overview.md first.
- **Consent and safety are part of the feature:** only your own voice; Sarvam's consent sentence shown and agreed before recording; the voice is labelled with the reader's name; a "delete my voice" button that also deletes it at Sarvam; demo voices deleted after 7 days; only a few voices at a time (the Starter plan keeps 50 for the whole account).
- The beta TTS model as an optional voice, only if its terms allow it in a public repo.
- Posts: the loved-one voice clip.

### Night 4 (28 Dec, home): polish and video
- Fix everything from the phone tests; a native speaker checks Tamil and one more language.
- Record the demo video (section 8, updated for walk-talk-listen and pocket mode).
- README with a human story at the top (why Panna, from the work on Awaaz Pariksha), plus the demo video and live link.

### Night 5 (29 Dec): ship by 9 PM
- Final checks at all 8 sizes and in both themes, final commit, **Shipped**, final submission on Discord.

Night 1–3 code must already take the language from settings (no hard-coded Hindi), so night 4 only adds strings and voices.

**Cut line:** if behind, drop in this order: 3.11 habit, push notifications, 3.9 translate (keep at least Hindi ↔ English), 3.8 spelling, 3.7 recap, Elderly and Learns by listening presets. **Never drop:** listen, talk to it, save, tell back, review, the Listen only profile.

---

## 8. Demo video (2 minutes)

1. **0:00–0:15, the problem:** "India has very few books blind readers can use. Busy readers forget most of what they hear."
2. **0:15–0:55, a blind student:** opens Panna with TalkBack, scans a Hindi textbook page with sound guidance, listens, asks "प्रकाश संश्लेषण का मतलब?" (what does photosynthesis mean?), and tells it back. Panna says what was remembered and what was missed.
3. **0:55–1:35, a busy reader:** a 250-page English book on headphones; "go to chapter 6"; headphone button → "what does ephemeral mean?"; "help me remember this". Next morning: "You have 3 things to remember today."
4. **1:35–1:50, a child:** "elephant ki spelling?" and a quick spelling practice.
5. **1:50–2:00:** the same English page heard in Tamil, then Bengali, in two quick cuts. "11 languages. Built with Sarvam Vision, Saaras, Bulbul, Sarvam Translate, Sarvam 105B and Prism. Panna: read anything, remember it."

---

## 9. Leaderboard checklist (10% of the score)
- [ ] Public repo; commit on 25, 26, 27, 28 and 29 December (IST).
- [ ] The code uses Document AI, Saaras and Bulbul for real (only 3 count; 105B and Prism are extra).
- [ ] 2 social posts tagging @SarvamAI and @SarvamForDevs with #SarvamYearEndHackathon, added on the hackathon page.
- [ ] Product feedback form.
- [ ] Started → Building → Shipped through the update form.

## 10. Open decisions (the user decides)
1. **Product name:** Panna is a working name.
2. **Testers:** who the blind readers are for night 4.
3. **Native-speaker review** of the machine-translated menus, at least for Tamil and one more language.
