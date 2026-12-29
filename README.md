# पन्ना Panna

**Read any book by listening.** Panna reads your own PDF, EPUB or a photographed page aloud, one sentence at a time, in 11 languages. Stop it whenever you like and speak: ask what a word means, save a line, go to another chapter, or tell the chapter back in your own words and hear what you remembered.

**Try it:** [panna-flax.vercel.app](https://panna-flax.vercel.app) (no login) · **Demo video:** [2½ minutes, real Sarvam audio](https://panna-flax.vercel.app/demo/panna-demo.mp4)

It was made first for people who cannot see the page. In the *Listen only* profile, one tap anywhere starts it, and after that everything can be done by voice. The same app has profiles for busy readers, children, elderly readers and people who learn by listening.

## What it does

| | |
|---|---|
| Listen | The line being read is underlined; the next sentences are fetched ahead and kept on the device |
| Talk | Tap, press Space or press the headphone button. Hindi, English, mixed speech and other Indian languages |
| Ask | Answers use only the book up to where you are, so they never spoil what comes next |
| Save and remember | Saved lines become questions that come back after 1, 3, 7 and 21 days |
| Tell it back | Say what the chapter was about. Panna quotes what you got right and saves what you missed for later |
| Scan | Point the phone at a page. It tells you to move up, down, left or right, and takes the photo itself |
| Pocket mode | Put the phone away. Press the earphone button once to talk, twice to stop or go on. The screen stays dark and ignores touches; hold it for two seconds to leave |
| A loved one’s voice | A parent records about fifteen seconds once, with consent. Books are then read in that voice, in any of the 11 languages. The recording stays on the phone and goes to Sarvam only with each line to read |
| Your own notes | While reading, say “note” and speak your thought, in any language or a mix. Sarvam Dictate turns it into clean text (no “um”s, and “sorry, I mean…” is applied) and Panna keeps it beside the line |

## Sarvam products used

| Product | Used for |
|---|---|
| Bulbul v4 Flash | Reading aloud, with a narrator for each language |
| Saaras v4 (`codemix`) | Understanding speech, with the book's names as key terms |
| Sarvam Prism | Choosing what the listener meant, judging tell-backs and recall |
| Sarvam 105B and 105B Conversations | Answers, explanations, key points, recall questions |
| Sarvam Vision (Document AI) | Reading photographed and scanned pages |
| Sarvam Translate | Hearing a book in another language |
| Sarvam Dictate | Turning a reader’s spoken note into clean text, with the book’s names spelled right |
| Sarvam Instant Voice Cloning | Reading a book in a loved one’s voice (the recording is sent with each line, never saved as a voice at Sarvam) |

Clear commands such as "go on" or "chapter two" are understood in code on the device, without a model call.

## Run it

Needs Node 22 and Chrome.

```
npm install
copy .env.example .env      (then put your key after SARVAM_API_KEY=)
npm run dev
```

- `npm run dev:mock` runs without a key or credits: fixed replies and a soft hum for a voice.
- `npm run smoke` makes one small live call to each Sarvam service.
- `npm run strings` makes the menus for the nine languages other than English and Hindi. Until then those menus are in English.
- `/states?dev=1` shows every message, empty state, error and alert, by day and by night.

To deploy, import the repository in Vercel and add `SARVAM_API_KEY` as an environment variable. The key is only ever used by the functions in `api/`.

## Tests

- `npm test`: sentence splitting, chapters, commands, review dates, quote checks, and the exact requests sent to Sarvam.
- `npm run check:flows`: whole journeys in real Chrome, including the *Listen only* one with a single tap, and pocket mode driven only by the earphone button.
- `npm run check:screens`: every screen at eight sizes, by day and by night, checked for overflow, small targets and contrast.

The browser checks are a **scripted harness**: Chrome's microphone plays a recording and the replies are fixed. They show that the app behaves. They do not show how well speech is recognised in a noisy room, or how Panna works with TalkBack on a real phone.

## Privacy

Books, saved lines and progress stay in the browser on your device. Only the sentence being read, the recording of what you said, or the page you scanned is sent to Sarvam. Anyone who can open your browser can see your books; there are no accounts.
