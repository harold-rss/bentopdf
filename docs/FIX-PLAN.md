# BentoPDF fix plan (handoff)

Written 19 Dec 2026 for a fresh session to pick up cold. Branch: `claude/practical-albattani-q7nktt`.
This is Harold's fork, used as an offline contract PDF app (web, Windows via `desktop/`, Android via `android/`).
Do not merge to `main`, cut a signed release, publish, or install anything on Harold's devices without his say-so.

## State on 19 Dec

- `npx tsc --noEmit`, `npx vitest run` (168 tests) and `npx vite build` all pass.
- `src/tests/features.test.ts` builds real PDFs with pdf-lib, runs each tool's own logic and checks the output file.
  Extend it for every fix below; it is the cheapest way to prove a tool works.
- Done in commit 3e96f1d: Flatten (annotations + no dangling widget refs), Merge (same-name files, stale cache,
  encrypted inputs, bad ranges), Remove/Edit Metadata (XMP), repeat-press stacking in Rotate, Page numbers,
  Watermark, Header/footer, editor Save applies pending redactions, removed unused `redact.ts`.

## Update 19 Dec, evening

- Done in commit 1858f72: Sign tool resets placements for each PDF, maps the box through the page viewport
  (fixes MediaBox/CropBox offsets), and works on a copy. Signatures on 90/270° pages are placed in the right
  spot but the image is not yet rotated to match: still open.
- Playwright installed from npm, but its Chromium download was refused by this cloud session's network
  settings, so no browser tests or screenshots yet. Ask Harold to allow the browser download host, or use a
  session whose environment already has a Chromium (check `~/.cache/ms-playwright` or `which chromium`).

## Phase 1: prove redaction really removes content (highest risk for a contract app)

Redaction only exists in the EmbedPDF editor (`src/js/utils/pdf-editor.ts`). EmbedPDF's PDFium build has
`EPDFText_RedactInQuads` / `EPDFPage_ApplyRedactions`, but nobody has checked the output yet.

1. Install Playwright + Chromium on the cloud machine. Harold approved this on 19 Dec 2026 ("Install Playwright"),
   for the session's own cloud machine only; nothing goes on his phone or PC. Wait for his go after the credit reset.
2. Script: open the built app, load a generated PDF containing `SECRET-123` (text) and an image, mark an area
   redaction and a text redaction, then save via the app's save path.
3. Check the saved file with pdf.js `getTextContent()` and by searching decoded content streams: `SECRET-123`
   must be gone, the image pixels under the box must be gone, and nothing remains in annotations or `/Info`.
4. Also check the editor's own toolbar Download/Export button: it bypasses `getEditorPdfBytes`, so pending
   (unapplied) redactions may leave with it. If so, hide that button or route it through `getEditorPdfBytes`.

## Phase 2: interface checks in a real browser (Harold: "interface breaks when I zoom or sign")

With the same Playwright setup, at 375x812 (phone), 768x1024 and 1366x768, and browser zoom 100/150/200%:
- Home grid, each tool page, the editor toolbar and side panels: no overlap, no clipped buttons, nothing
  off-screen, modals scroll.
- Editor zoom in/out and pinch: toolbar stays usable, page stays centred.
- Sign tool (`src/js/logic/sign-pdf.ts`): draw/type/upload a signature, place, move, resize, change page, save.
  Known bugs: placements carry over to the next PDF (state never reset, can throw past the last page) and
  placement is wrong on rotated pages (MediaBox vs rotated viewport; use `viewport.convertToPdfPoint`).
- Crop and Form Filler: uploading a second file adds click handlers again (one click = several downloads,
  Next skips pages). Use `.onclick =` instead of `addEventListener`.
Screenshot each failure; fix CSS/handlers; add a Playwright smoke script under `scripts/`.

## Phase 3: tool bugs found by reading the code

All done on 20 Dec 2026 (commits f1c313e to the JPG/Image to PDF commit). 178 tests pass:
- One shared page-range parser (`parsePageSelection` in `utils/helpers.ts`): reversed and open-ended ranges,
  clamping, and bad parts reported to the user. Used by delete, extract, split, remove annotations, merge.
- Same-name files kept apart in alternate merge, image to PDF, PDF to ZIP.
- Encrypt / Decrypt / Change Permissions use `@cantoo/pdf-lib` (AES-256) on the real document; no more
  JPEG pages. Owner-password-only PDFs open everywhere; Decrypt accepts an empty password.
- Compress: only plain RGB/grey JPEGs re-encoded, colour space fixed, /Decode dropped, WebP off.
- Rasterizing tools (invert, greyscale, text colour, destructive crop, OCR, legacy compress) keep page size.
- Crop (keep quality) correct on turned pages and with an existing crop box.
- Form Filler: multi-select keeps all choices, loader never sticks, failed fields named.
- Crop and Form Filler no longer stack click handlers.
- Desktop: edits during a save stay unsaved; failed/cancelled saves disarm a pending close; files opened from
  Explorer never replace unsaved work.
- Sign: signatures on turned pages read upright. Editor's own Download applies pending redactions first.
- Watermark opacity 0 and centred rotation; background colour keeps links/fields/rotation; Fix page
  dimensions lays out turned pages as seen; phone photos upright (EXIF orientation).

Still open from this phase:
- Fix page dimensions still uses `embedPage`, so links and form fields on resized pages are lost (layout is
  right now). A fix would copy the page and change its MediaBox plus a content matrix instead.
- `pdfkit` and `blob-stream` are no longer imported anywhere in `src/js`; remove them from `package.json` and
  `vite.config.ts` (`optimizeDeps.include`) once a browser check confirms nothing else needs them.

## Harold's test notes (20 Dec): built, waiting for his test

Built on 20 Dec after Harold's go; none could be checked in a browser here, so each needs his test:
- Blend Mode menu: removed by `removeBlendModeMenuPlugin` in `vite.config.ts` (build fails if the editor
  library changes shape). Highlights keep Multiply.
- Comments: toolbar button hidden (`disabledCategories: ['panel-comment']`); a Comments tab is added to the
  left side panel (`simplifyEditor` in `src/js/utils/pdf-editor.ts`).
- Escape and right-click leave any tool (clicking the tool again already did); one tool at a time between
  drawing tools and the Signature / Rubber stamp panels (`simplifyEditor`).
- Redact is one step (`simplifyEditor`): any marked area or text is applied at once (black box, text removed);
  the redact toolbar shows only the Redact button; the "Redact Defaults" colour panel is closed. Applied
  redactions can't be undone in the editor (EmbedPDF purges them from history); closing without saving keeps
  the original file.
- Split: modes renamed, each typed part its own file, "Every few pages" mode (tests in features.test.ts).

Original notes:
- 20 Dec: remove the Blend Mode dropdown from the editor's annotation side panel; too complex, the top
  toolbar buttons are enough. Suggested approach: hide the control and fix blend mode in code, highlights
  on Multiply (keeps text readable), everything else Normal.
- 20 Dec: the button at the right end of the editor toolbar that shows who did what on the document
  (comments/activity panel toggle) should move off the toolbar into a side-panel button.
- 20 Dec: getting stuck in a drawing mode (e.g. a polyline still being drawn). Every tool mode must be easy
  to leave: Escape, right-click, or clicking the active tool button again. Applies to shapes, polyline/polygon,
  ink, highlight, underline, strikethrough and every other tool mode in the editor.
  - Same root cause, fix together: on the Insert tab, Signature and Image both show as active at once. Only one
    tool may be active at a time across all tabs (picking one turns off the last). Panel toggles such as the
    colour palette button are separate and may stay on.
- 20 Dec: Split gave one file. Not a bug, but the default mode is really "extract": "Extract by Page Range"
  and "Even/Odd" put the chosen pages into one PDF; only "Split All Pages" (or ticking "download as ZIP")
  gives one PDF per page. Proposed: in range mode each comma-separated part becomes its own PDF
  (e.g. "1-3, 4-6" gives two files in a ZIP), add a "Split every N pages" mode, and rename the modes so the
  result is clear before pressing the button. Needs a grouped range parser (parsePageSelection merges parts).
  - Harold: the "How it works" box under Extract by Page Range reads as if each comma part becomes its own
    file. Make the default range mode do exactly that (each comma part its own PDF, in a ZIP), and make every
    mode's help text say exactly what comes out (how many files, which pages in each).

## Phase 4: Harold's open items from 25 Nov

- Install and test the Android APK on his phone (his step; give him the CI artifact link).
- Signed release (keystore and signing are his to set up; prepare the workflow only).
- Viewer-first flow: opening a PDF goes straight to viewing, with tools one tap away.

## Suggested order for one long session

Phase 1 (must), Phase 2 (sign + zoom), Phase 3 items 2, 3, 6, 7, 8, 9, 11 (all small), then 4 and 5,
then 1 (large) if time remains. Run `npx tsc --noEmit && npx vitest run && npx vite build` before each push.

## 22 Dec: new look
- Home: one big "Open a PDF" button, a search box that asks "What do you want to do?", tabs as one pill bar, and tool cards with a purple icon badge, name and one line.
- Apps (Windows and Android): a slim home bar with the logo and Open a PDF, since the website header is hidden there.
- Tool screens: one panel, an "All tools" back button, a big drop area that says "Stays on this device", round purple main buttons, larger inputs with purple focus rings.
- Check: every tool screen opens (src/tests/screens.test.ts); file tools run on generated PDFs (src/tests/tools-run.test.ts, features.test.ts).
- Browser tool checks: `.github/workflows/tool-checks.yml` runs `scripts/check-offline.mjs` and `scripts/check-tools.mjs` in Chromium. It runs the editor (Escape and right-click leave a tool, contents link jumps, redact removes text, undo brings it back), compress, greyscale, remove blank pages, crop (both modes), compare, PDF to JPG/PNG/WebP/TIFF/BMP, scan, TIFF, HEIC, OCR and sign on generated files and checks the output. A failing tool is listed in the run summary and the `tool-checks` artifact (report.md and screenshots) but does not fail the run.
