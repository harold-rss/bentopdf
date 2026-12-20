# New interface (approved and built 20 Dec 2026)

Goal (Harold): far fewer tools, grouped under top tabs, dark teal, simple and clear.
68 tools today -> 19.

## Top tabs and tools

| Tab | Tools |
|---|---|
| Edit | PDF Editor (view, highlight, comment, redact, sign, fill forms) · Compare two PDFs |
| Pages | Organize pages · Crop · Numbers & headers · Watermark · Page size · Make smaller |
| Merge & Split | Merge · Split |
| Convert | Images to PDF · Word to PDF · Text to PDF · PDF to images · PDF to text · Make searchable (OCR) |
| Protect | Password & permissions · Flatten · Clean up |

## Keep / merge / drop

- Keep: PDF Editor, Compare, Crop, Watermark, Merge, Split, Word to PDF, OCR, Flatten.
- Merge into PDF Editor: Sign PDF, Form Filler (the editor already signs and fills forms).
- Merge into Organize pages (one thumbnail screen): Organize, Duplicate & Organize, Delete, Rotate, Reverse,
  Add blank page, Remove blank pages.
- Merge into Numbers & headers: Page numbers, Header & footer.
- Merge into Page size: Fix page size, Page dimensions.
- Merge into Make smaller: Compress, PDF to greyscale (an option).
- Merge into Merge: Alternate & mix pages (an option).
- Merge into Split: Extract pages.
- Merge into Images to PDF: JPG, PNG, WebP, SVG, BMP, HEIC, TIFF to PDF, Scan to PDF.
- Merge into Text to PDF: Text to PDF, Markdown to PDF.
- Merge into PDF to images: PDF to JPG, PNG, WebP, BMP, TIFF (pick the format).
- Rename: PDF to Markdown -> PDF to text.
- Merge into Password & permissions: Encrypt, Decrypt, Change permissions.
- Merge into Clean up: Remove metadata, View/Edit metadata, Remove annotations.
- Drop (rare for contracts): Invert colours, Background colour, Change text colour, Divide pages, N-up,
  Combine to single page, Posterize, PDFs to ZIP.

## Dark teal palette

| Use | Colour |
|---|---|
| Background | #0F2A2E |
| Panels | #163B40 |
| Borders | #1F4F55 |
| Accent (buttons, active tab) | #2BB3A3 |
| Accent hover | #3FD0BF |
| Text | #E6F4F2 |
| Muted text | #9DB8B5 |

## Also folded in

- Editor style panels for Highlight, Underline and Strikethrough: colour only (no opacity or other settings).
- Undo last redaction before saving: recommended, so a mis-click is not permanent until Save.

## New name and icon (Harold, 20 Dec)

- Name: **PurplePDF** (window titles, installer, app list, Android app name, page titles).
- Icon ideas (pick one):
  1. A purple page with a folded top-right corner and a white tick: "signed and done".
  2. A purple page with a white fountain-pen nib: contracts and signing.
  3. A rounded purple square with a white "P" whose bowl is a page with a folded corner.
- Installer: keep `appId` `app.bentopdf.offline` so the new installer replaces the old BentoPDF install
  instead of adding a second app. The install folder and the name in Installed apps change to PurplePDF.
  Electron keeps settings under the product name, so saved signatures and settings start fresh once.
- Android: keep the package id so the new APK updates the old app in place.

## Links in the editor (Harold, 20 Dec)

- Seen: clicking a contents-page entry selects the link as an editable box (handles, delete, "Go to Link"),
  and "Go to Link" does nothing.
- Why it selects: the editor's annotation layer treats links as ordinary annotations because nothing is locked
  (`annotations.locked` defaults to `LockModeType.None`). Locked annotations let the click through, and the
  editor's LinkLockedMode then follows the link.
- Why Go to Link does nothing (from `navigateTargetMethod` in `@embedpdf/plugin-annotation`): when the link's
  target has no resolved page it returns "unsupported" and nothing happens. Contents pages made by Word use
  named destinations (e.g. `_Toc123`), which most likely come through unresolved. Not confirmed without his file.
- Proposed fix: lock link annotations so a plain click follows the link (jump to the page, or open the web
  address), with no selection box; resolve named destinations with pdf.js when the editor can't, then scroll
  to that page. Links can only be selected for editing in an explicit edit mode, if at all.

## Built (20 Dec)

Harold approved with his own icon (white stamp on purple) and "teal and purple". Built: rename to PurplePDF
(app IDs unchanged), icons for Windows/Android/web, dark teal with purple accents (Tailwind theme remap in
`src/css/styles.css`, editor theme in `pdf-editor.ts`), 5 tabs / 19 cards (`src/js/config/tools.ts`, choice
screens in `src/js/main.ts`), "Purple"+"PDF" overlapping wordmark, links follow on click (link category locked),
markup style panels colour-only, and "Undo last redaction" (snapshot before each applied redaction; undo reopens
the snapshot). None of the editor changes could be tried in a browser here.
