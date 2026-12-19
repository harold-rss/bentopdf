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

## Phase 3: tool bugs found by reading the code (ranked; S/M/L = size)

1. Encrypt / Change Permissions / Decrypt rasterize every page to JPEG (text, links, forms lost) and report
   Success. Use real encryption (e.g. `@cantoo/pdf-lib` or qpdf-wasm). At minimum warn first. (L)
2. PDFs with only an owner password (open with no password) are refused everywhere, and Decrypt refuses an
   empty password. Accept empty password / auto-decrypt on load (`fileHandler.ts:22`, `decrypt.ts:12`). (S)
3. Compress keeps `/ColorSpace DeviceCMYK` and `/Decode` on re-encoded RGB JPEGs: garbled colours
   (`compress.ts:131-142`). Set DeviceRGB, drop `/Decode`, only recompress DCT images. (S)
4. Rasterizing tools make pages physically bigger (page size set to canvas pixels): invert-colors, greyscale,
   change-text-color, cropper, ocr-pdf, compress (Photon). Divide by render scale. (S-M)
5. Crop lands wrong on rotated pages or with an existing CropBox (`cropper.ts:133-168`). (M)
6. Page ranges: `3-1`, `5-20` on a 10-page file, `5-` are silently skipped. One shared parser in
   `utils/helpers.ts` that clamps, flips and reports bad parts; use it in delete/extract/split/remove-annotations/merge. (S-M)
7. Same-name collisions remain in alternate-merge (`:29/:84`), image-to-pdf (`:87`) and pdf-to-zip (`:17`). (S)
8. Form Filler keeps only the last choice of a multi-select (`select()` per option), and `renderPage` has no
   try/finally so an error leaves the loader up forever. (S)
9. Desktop: edits made during a save are marked saved (`desktop.ts:77-83`); a failed save during close never
   calls `saveAbandoned` (`desktop/main.cjs:340`); opening a file from Explorer can replace unsaved work without
   asking (`main.cjs:190`, `desktop.ts:54`). (S)
10. Smaller: fix-dimensions / change-background-color use `embedPage` (drops rotation, links, fields);
    jpg/image-to-pdf ignore EXIF orientation; watermark opacity 0 becomes 0.3 and angled text rotates around its
    corner; change-permissions counts unrelated checkboxes. (S each)
11. Sign tool, Watermark etc. still mutate `state.pdfDoc` in place elsewhere (sign-pdf `:400`). Same copy fix. (S)

## Phase 4: Harold's open items from 25 Nov

- Install and test the Android APK on his phone (his step; give him the CI artifact link).
- Signed release (keystore and signing are his to set up; prepare the workflow only).
- Viewer-first flow: opening a PDF goes straight to viewing, with tools one tap away.

## Suggested order for one long session

Phase 1 (must), Phase 2 (sign + zoom), Phase 3 items 2, 3, 6, 7, 8, 9, 11 (all small), then 4 and 5,
then 1 (large) if time remains. Run `npx tsc --noEmit && npx vitest run && npx vite build` before each push.
