# Third-party code

Code and assets in this repository that we did not write.

## Copied into the repository

| Path | Source | Licence | Changes |
|---|---|---|---|
| `components/ui/{badge,button,input,label,sonner}.tsx` | [shadcn-ui/ui](https://github.com/shadcn-ui/ui) @ `0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4`, added with `shadcn` CLI 4.23.1 (style `new-york`) | MIT, © 2023 shadcn (`components/ui/LICENSE-shadcn.md`) | Sizes raised to the 44 px touch floor; colours limited to tokens; dark-mode classes and `next-themes` removed (one theme). `label.tsx` is unchanged. |
| `public/fonts/figtree-latin.woff2` | [Figtree](https://github.com/erikdkennedy/figtree) | SIL OFL 1.1 (`public/fonts/OFL-Figtree.txt`) | Latin subset, variable weight |
| `public/fonts/geist-mono-latin.woff2` | [Geist Mono](https://github.com/vercel/geist-font) | SIL OFL 1.1 (`public/fonts/OFL-GeistMono.txt`) | Latin subset, variable weight |
| `CODE_OF_CONDUCT.md` | [Contributor Covenant](https://www.contributor-covenant.org/version/2/1/code_of_conduct.html) 2.1 | CC BY 4.0 (attribution at the end of the file) | Enforcement contact filled in |

## Installed from npm (not copied)

| Package | Version | Licence |
|---|---|---|
| next | 16.4.6 | MIT |
| react, react-dom | 19.3.1 | MIT |
| tailwindcss, @tailwindcss/postcss | 4.3.5 | MIT |
| motion | 14.14.0 | MIT |
| radix-ui | 1.8.1 | MIT |
| cn | 0.5.2 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| lucide-react | 1.83.0 | ISC |
| uqr (QR codes for the judge chat link) | 0.1.3 | MIT |
| sonner | 2.0.8 | MIT |
| zod | 4.6.7 | MIT |
| @playwright/test (tests only) | 1.65.1 | Apache-2.0 |
| vitest (tests only) | 5.1.2 | MIT |
| typescript (build only) | 5.9.3 | Apache-2.0 |

Licences were read from each package's `package.json` in `node_modules` at install time.

## Referenced by the n8n flow (not installed here)

| Package | Version | Licence | Used for |
|---|---|---|---|
| n8n-nodes-kipps | 1.1.0 | MIT | node type `n8n-nodes-kipps.kippsAi` and credential `kippsAiApi` named in `n8n/nod-follow-up.json` |
| n8n-nodes-base | 3.6.4 | n8n Sustainable Use License | core node types named in `n8n/nod-follow-up.json`; the user's own n8n provides them |

## Generated audio

| File | Made with | Used for |
|---|---|---|
| `demo/voice-note/vn-01.ogg` | ElevenLabs text-to-speech, stock premade voice (not anyone's own voice or a copy of one) | the one Hindi guest voice note of the live run (`evidence/live/voice-note-clip.json`) |
| `demo/voice-test/vt-01.ogg` | ElevenLabs text-to-speech, stock premade voice (not anyone's own voice or a copy of one) | the duty manager's one line in the browser test of the voice agent (`evidence/voice/web-test-clip.json`) |

## Our own earlier code

The page scaffold is our own starter code, written before build week and copied in on 16 December 2026: design tokens,
`components/kit`, the static and visual-floor tests, and the deploy script. Its sample product was removed.

Written for Nod during build week: `components/product`, `lib/machine.ts`, `lib/run.ts`, `messages/`, `data/demo.json`,
`tests/machine.test.mjs`, `tests/e2e/judge-path.spec.ts`, `scripts/gate.sh`, the mark, `docs/`.
