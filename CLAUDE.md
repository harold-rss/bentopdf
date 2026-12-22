# BentoPDF (Harold's offline contract PDF app)

Read `docs/FIX-PLAN.md` first: it holds the current state, what is done, and what is pending.

## Harold's standing rule

**Simple and clear, everywhere in this project.** Every screen, label, help text and message must say plainly
what will happen before the user presses the button, and do exactly that. Prefer fewer options. Remove
controls that confuse rather than adding explanations for them. If a mode's name or help text could be
misread, change the behaviour or the words until it can't.

## Working rules

- Work on a `claude/` branch; Harold merges. Don't cut a signed release, publish, or install anything on his
  devices.
- When Harold sends test notes and says "don't build yet", record them in `docs/FIX-PLAN.md` as pending and wait
  for his go.
- Before each push run `npx tsc --noEmit && npx vitest run && npx vite build`.
- `src/tests/features.test.ts` runs the tools on generated PDFs; add a test there for each tool fix.
- The app must work fully offline (see README); `npm run test:run` includes guards against CDN references.

## Logo (Harold, Dec 22)
- The logo is the stamp over the ink splash that reads "Purple PDF". Where it is too small for the whole logo, always use the stamp only. Never a lone "P".
- `scripts/make-logo.py` builds every icon from Harold's drawing.
