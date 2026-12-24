// pdf.js loads image decoders and the standard fonts at run time, so they are served from our own site.
import { cpSync, rmSync } from 'node:fs';
rmSync('public/pdfjs', { recursive: true, force: true });
for (const d of ['wasm', 'standard_fonts']) cpSync(`node_modules/pdfjs-dist/${d}`, `public/pdfjs/${d}`, { recursive: true });
