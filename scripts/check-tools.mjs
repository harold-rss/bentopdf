// Runs the tools that need a real browser (canvas, pdf.js, the editor) on
// generated files and checks what they produce. Also saves screenshots of
// the home screen and the main tool screens.
//
//   npm run build
//   node scripts/check-tools.mjs
//
// Results go to the console, to tool-checks/report.md, and (on GitHub) to
// the run's summary and annotations. The script exits with 0 even when a
// tool check fails, so a failing tool shows in the report instead of
// failing the whole build. Set CHECK_TOOLS_STRICT=1 to exit with 1.
//
// Needs Playwright with Chromium (not a project dependency):
//   npm i --no-save playwright && npx playwright install chromium
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { PDFDocument, PDFName, PDFNull, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';

const require = createRequire(import.meta.url);
let chromium;
try {
    ({ chromium } = require('playwright'));
} catch {
    console.error('Playwright is not installed. See the note at the top of scripts/check-tools.mjs.');
    process.exit(2);
}
const UTIF = require('utif');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4181;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const outDir = resolve(process.env.CHECK_TOOLS_OUT || join(root, 'tool-checks'));
const shotsDir = join(outDir, 'screenshots');
mkdirSync(shotsDir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'purplepdf-tools-'));
const results = [];

// ---------------------------------------------------------------- fixtures

async function savePdf(doc, name) {
    const file = join(work, name);
    writeFileSync(file, await doc.save());
    return file;
}

// Three pages of text, the middle one blank.
async function makeTextPdf() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const line of ['FIRST PAGE TEXT', null, 'THIRD PAGE TEXT']) {
        const page = doc.addPage([595, 842]);
        if (line) {
            page.drawText(line, { x: 60, y: 700, size: 34, font });
            page.drawRectangle({ x: 60, y: 300, width: 300, height: 200, color: rgb(0.9, 0.2, 0.2) });
        }
    }
    return savePdf(doc, 'three-pages.pdf');
}

async function makeChangedPdf() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    page.drawText('FIRST PAGE CHANGED', { x: 60, y: 700, size: 34, font });
    return savePdf(doc, 'changed.pdf');
}

// Page 1: a secret line at the top, a line to keep lower down, and a
// contents link that jumps to page 3. Five pages so page 3 can scroll to
// the top of the view.
async function makeEditorPdf() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = [];
    for (let i = 1; i <= 5; i++) {
        const page = doc.addPage([612, 792]);
        page.drawText(`CHAPTER ${i}`, { x: 72, y: 400, size: 40, font });
        pages.push(page);
    }
    const first = pages[0];
    first.drawText('SECRET-ACCOUNT-778899', { x: 72, y: 705, size: 28, font });
    first.drawText('Go to chapter 3', { x: 72, y: 600, size: 24, font, color: rgb(0.2, 0.3, 0.9) });
    first.drawText('KEEP THIS LINE', { x: 72, y: 250, size: 28, font });
    const link = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [66, 590, 330, 630],
        Border: [0, 0, 0],
        Dest: [pages[2].ref, PDFName.of('XYZ'), PDFNull, PDFNull, PDFNull],
    });
    first.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]));
    return savePdf(doc, 'editor.pdf');
}

function png(width, height, pixel) {
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (width * 3 + 1)] = 0;
        for (let x = 0; x < width; x++) {
            const [r, g, b] = pixel(x, y);
            const o = y * (width * 3 + 1) + 1 + x * 3;
            raw[o] = r;
            raw[o + 1] = g;
            raw[o + 2] = b;
        }
    }
    const chunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const td = Buffer.concat([Buffer.from(type), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(td) >>> 0);
        return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

// A "photo of a paper page": white with a dark block of "text".
const paper = (x, y) => (x > 40 && x < 360 && y > 60 && y < 120 ? [20, 20, 20] : [250, 250, 245]);

function makePng(name = 'scan.png') {
    const file = join(work, name);
    writeFileSync(file, png(400, 560, paper));
    return file;
}

function makeTiff() {
    const w = 400;
    const h = 560;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const [r, g, b] = paper(x, y);
            rgba.set([r, g, b, 255], (y * w + x) * 4);
        }
    const file = join(work, 'scan.tiff');
    writeFileSync(file, Buffer.from(UTIF.encodeImage(rgba, w, h)));
    return file;
}

function makeBmp() {
    const w = 120;
    const h = 80;
    const row = Math.ceil((w * 3) / 4) * 4;
    const buf = Buffer.alloc(54 + row * h);
    buf.write('BM', 0, 'latin1');
    buf.writeUInt32LE(buf.length, 2);
    buf.writeUInt32LE(54, 10);
    buf.writeUInt32LE(40, 14);
    buf.writeInt32LE(w, 18);
    buf.writeInt32LE(h, 22);
    buf.writeUInt16LE(1, 26);
    buf.writeUInt16LE(24, 28);
    buf.writeUInt32LE(row * h, 34);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const o = 54 + y * row + x * 3;
            buf[o] = 200; // blue
            buf[o + 1] = x * 2; // green
            buf[o + 2] = 40; // red
        }
    const file = join(work, 'picture.bmp');
    writeFileSync(file, buf);
    return file;
}

function makeSvg() {
    const file = join(work, 'logo.svg');
    writeFileSync(
        file,
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"><rect width="200" height="120" fill="#8E44AD"/><circle cx="60" cy="60" r="40" fill="#fff"/></svg>'
    );
    return file;
}

async function makeDocx() {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const para = (text, style = '') =>
        `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
    const zip = new JSZip();
    zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
    );
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${para('WORD-HEADING-CHECK', 'Heading1')}${para('The tenant pays rent on the first day.')}</w:body></w:document>`);
    const file = join(work, 'letter.docx');
    writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
    return file;
}

// ----------------------------------------------------------- output checks

async function pdfInfo(bytes) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return {
        pages: doc.getPageCount(),
        title: doc.getTitle() ?? '',
        rotations: doc.getPages().map((p) => p.getRotation().angle),
        annots: doc.getPages().map((p) => p.node.Annots()?.size() ?? 0),
        boxes: doc.getPages().map((p) => {
            const c = p.getCropBox();
            return [Math.round(c.width), Math.round(c.height)];
        }),
    };
}

let pdfjs;
async function pdfText(bytes) {
    pdfjs ??= await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, verbosity: 0 }).promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        text += content.items.map((it) => it.str).join(' ') + '\n';
    }
    await doc.destroy();
    return text;
}

const MAGIC = {
    jpg: (b) => b[0] === 0xff && b[1] === 0xd8,
    png: (b) => b[0] === 0x89 && b[1] === 0x50,
    webp: (b) => b.toString('latin1', 8, 12) === 'WEBP',
    tiff: (b) => b.toString('latin1', 0, 2) === 'II' || b.toString('latin1', 0, 2) === 'MM',
    bmp: (b) => b.toString('latin1', 0, 2) === 'BM',
};

// --------------------------------------------------------------- the runner

async function startServer() {
    const server = spawn(
        process.execPath,
        [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
        { cwd: root, stdio: 'ignore' }
    );
    for (let i = 0; i < 80; i++) {
        try {
            if ((await fetch(ORIGIN)).ok) return server;
        } catch {
            /* not up yet */
        }
        await new Promise((r) => setTimeout(r, 250));
    }
    server.kill();
    throw new Error('Preview server did not start. Run `npm run build` first.');
}

async function check(area, name, fn) {
    const started = Date.now();
    try {
        const note = await fn();
        results.push({ area, name, ok: true, note: note || '', seconds: Math.round((Date.now() - started) / 1000) });
        console.log(`  ok    ${name}${note ? ` (${note})` : ''}`);
    } catch (err) {
        const message = String(err?.message ?? err).split('\n')[0].slice(0, 900);
        results.push({ area, name, ok: false, note: message, seconds: Math.round((Date.now() - started) / 1000) });
        console.log(`  FAIL  ${name}: ${message}`);
    }
    return Date.now() - started;
}

const server = await startServer();
const browser = await chromium.launch();
const pageErrors = [];
try {
    const textPdf = await makeTextPdf();
    const changedPdf = await makeChangedPdf();
    const editorPdf = await makeEditorPdf();
    const scanPng = makePng();
    const scanTiff = makeTiff();

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    await context.addInitScript(() => {
        window.__PURPLEPDF_TEST__ = true;
    });

    const newPage = async () => {
        const page = await context.newPage();
        page.on('pageerror', (err) => pageErrors.push(err.message.split('\n')[0]));
        // A tool's own "done" message must not block the next step.
        page.on('dialog', (d) => d.dismiss().catch(() => {}));
        return page;
    };
    const shot = (page, name, options = {}) => page.screenshot({ path: join(shotsDir, `${name}.png`), ...options });
    const openTool = async (toolId, files) => {
        const page = await newPage();
        await page.goto(`${ORIGIN}/index.html#tool=${toolId}`, { waitUntil: 'networkidle' });
        await page.waitForSelector('#tool-content h2', { timeout: 15000 });
        if (files) await page.setInputFiles('#file-input', files);
        return page;
    };
    // Clicks the tool's main button and returns the file it downloads.
    const runAndDownload = async (page, button = '#process-btn', timeout = 120000) => {
        await page.waitForSelector(`${button}:not([disabled])`, { state: 'visible', timeout: 60000 });
        const [download] = await Promise.all([page.waitForEvent('download', { timeout }), page.click(button)]);
        return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
    };

    // What sits under a point, looking inside the editor's shadow DOM.
    const describePoint = (page, x, y) =>
        page.evaluate(([px, py]) => {
            let el = document.elementFromPoint(px, py);
            const path = [];
            while (el) {
                path.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').slice(0, 2).join('.') : ''}`);
                const inner = el.shadowRoot?.elementFromPoint(px, py);
                if (!inner || inner === el) break;
                el = inner;
            }
            return path.slice(-4).join(' > ');
        }, [x, y]);
    const recordEvents = (page) =>
        page.evaluate(() => {
            window.__events = [];
            for (const type of ['pointerdown', 'mousedown', 'contextmenu', 'click', 'pointerup']) {
                window.addEventListener(type, (e) => window.__events.push(`${type}:${e.button}${e.defaultPrevented ? ':prevented' : ''}`), true);
            }
        });
    const closeAlert = async (page) => {
        const ok = page.locator('#alert-modal:not(.hidden) #alert-ok');
        if (await ok.count()) await ok.click().catch(() => {});
    };

    // ---- Look
    console.log('Look');
    await check('Look', 'Home screen (computer)', async () => {
        const page = await newPage();
        await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.tool-card');
        const state = await page.evaluate(() => ({
            tabs: document.querySelectorAll('#tool-tabs [role="tab"]').length,
            cards: document.querySelectorAll('#tool-grid .tool-card').length,
            icons: document.querySelectorAll('i[data-lucide]').length,
        }));
        if (state.tabs !== 5) throw new Error(`${state.tabs} tabs`);
        if (state.icons) throw new Error(`${state.icons} icon(s) not drawn`);
        await shot(page, '01-home', { fullPage: true });
        await page.click('#tool-tabs [role="tab"]:nth-child(2)');
        await shot(page, '02-home-pages-tab');
        await page.fill('#search-bar', 'sign');
        await page.waitForTimeout(300);
        await shot(page, '03-search-sign');
        await page.close();
        return `${state.cards} cards on the first tab`;
    });
    await check('Look', 'Home screen (phone)', async () => {
        const page = await newPage();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.tool-card');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        await shot(page, '04-home-phone', { fullPage: true });
        await page.close();
        if (overflow > 2) throw new Error(`page is ${overflow}px wider than the phone screen`);
    });
    await check('Look', 'A "What do you want to do?" list opens', async () => {
        const page = await newPage();
        await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'networkidle' });
        await page.click('#tool-tabs [role="tab"]:nth-child(2)');
        await page.click('.tool-card:has-text("Organize pages")');
        await page.waitForSelector('.choice-row', { timeout: 5000 });
        await shot(page, '05-choices');
        await page.close();
    });

    // ---- Editor
    console.log('Editor');
    const editor = await openTool('edit', editorPdf);
    const pageArea = editor.locator('#embed-pdf-container canvas, #embed-pdf-container img').first();
    const editorReady = await check('Editor', 'Opens and shows the PDF', async () => {
        await pageArea.waitFor({ state: 'visible', timeout: 60000 });
        await editor.waitForFunction(() => !!window.__purplepdfEditor, null, { timeout: 30000 });
        await editor.waitForTimeout(1500);
        await shot(editor, '10-editor');
    });
    const cap = (id) => `window.__purplepdfEditor.registry.getCapabilityProvider('${id}').provides()`;
    const editorBytes = async () =>
        Buffer.from(await editor.evaluate(async () => Array.from(new Uint8Array(await window.__purplepdfEditor.getBytes()))));

    await check('Editor', 'Escape leaves the Rectangle tool', async () => {
        await editor.getByText('Shapes', { exact: true }).first().click();
        await editor.getByRole('button', { name: 'Rectangle' }).first().click();
        await editor.waitForTimeout(300);
        const before = await editor.evaluate(`!!${cap('annotation')}.getActiveTool()`);
        if (!before) throw new Error('the Rectangle tool did not turn on');
        await editor.keyboard.press('Escape');
        await editor.waitForTimeout(300);
        if (await editor.evaluate(`!!${cap('annotation')}.getActiveTool()`)) throw new Error('still in the Rectangle tool after Escape');
    });
    await check('Editor', 'Right-click leaves the Rectangle tool', async () => {
        await editor.getByRole('button', { name: 'Rectangle' }).first().click();
        await editor.waitForTimeout(300);
        if (!(await editor.evaluate(`!!${cap('annotation')}.getActiveTool()`))) throw new Error('the Rectangle tool did not turn on');
        await pageArea.scrollIntoViewIfNeeded();
        const box = await pageArea.boundingBox();
        // A blank spot near the top right of page 1, inside the window.
        const x = box.x + box.width * 0.85;
        const y = box.y + Math.min(box.height * 0.08, 60);
        const under = await describePoint(editor, x, y);
        await recordEvents(editor);
        await editor.mouse.click(x, y, { button: 'right' });
        await editor.waitForTimeout(300);
        const events = await editor.evaluate(() => window.__events.join(' '));
        if (await editor.evaluate(`!!${cap('annotation')}.getActiveTool()`))
            throw new Error(`still in the Rectangle tool after right-click (under: ${under}; events: ${events})`);
    });
    await check('Editor', 'Contents link jumps to its page in one click', async () => {
        // Start with no tool on, as a reader would.
        await editor.keyboard.press('Escape');
        await editor.evaluate(`${cap('annotation')}.setActiveTool(null)`);
        await editor.waitForTimeout(300);
        await pageArea.scrollIntoViewIfNeeded();
        const box = await pageArea.boundingBox();
        // The link sits at x 66-330, y 590-630 (from the bottom) on a 612 x 792 page.
        const x = box.x + box.width * (200 / 612);
        const y = box.y + box.height * ((792 - 610) / 792);
        const under = await describePoint(editor, x, y);
        const pageRect = await editor.evaluate(
            `JSON.stringify(${cap('scroll')}.getRectPositionForPage?.(0, { origin: { x: 0, y: 0 }, size: { width: 612, height: 792 } }) ?? null)`
        );
        await editor.evaluate(`(() => { window.__nav = []; ${cap('annotation')}.onNavigate((e) => window.__nav.push(JSON.stringify(e.result))); })()`);
        await recordEvents(editor);
        await editor.mouse.click(x, y);
        let current = 0;
        for (let i = 0; i < 25 && current !== 3; i++) {
            await editor.waitForTimeout(200);
            current = await editor.evaluate(`${cap('scroll')}.getCurrentPage()`);
        }
        await shot(editor, '11-editor-after-link');
        if (current !== 3) {
            const nav = await editor.evaluate(() => window.__nav.join(' '));
            const links = await editor.evaluate(`(() => {
                const a = ${cap('annotation')};
                const docs = a.getState?.() ?? {};
                const objs = Object.values(docs.byUid ?? {}).map((t) => t.object).filter((o) => o && 'target' in o);
                const tools = (a.getTools?.() ?? []).filter((t) => /link/i.test(t.id)).map((t) => t.id + '[' + (t.categories ?? []).join(',') + ']');
                return JSON.stringify({
                    locked: a.getLocked?.(),
                    linkTools: tools,
                    links: objs.map((o) => ({ type: o.type, page: o.pageIndex, rect: o.rect, interactive: a.isAnnotationInteractive?.(o), target: o.target?.type })),
                });
            })()`);
            const events = await editor.evaluate(() => window.__events.join(' '));
            throw new Error(
                `view on page ${current}, not 3 (box ${Math.round(box.width)}x${Math.round(box.height)}; page rect ${pageRect}; under: ${under}; nav: ${nav || 'none'}; links: ${links}; events: ${events})`
            );
        }
        await editor.evaluate(`${cap('scroll')}.scrollToPage({ pageNumber: 1, behavior: 'instant' })`);
        await editor.waitForTimeout(800);
    });
    await check('Editor', 'Redact blacks out and removes the text in one step', async () => {
        await editor.evaluate(`(() => {
            window.__redactEvents = [];
            const r = ${cap('redaction')};
            r.onRedactionEvent((e) => window.__redactEvents.push(e.type + ':' + (e.success ?? '')));
            r.enableMarqueeRedact();
        })()`);
        await editor.waitForTimeout(300);
        const box = await pageArea.boundingBox();
        await editor.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.04);
        await editor.mouse.down();
        await editor.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.15, { steps: 12 });
        await editor.mouse.up();
        let events = [];
        for (let i = 0; i < 50 && !events.some((e) => e.startsWith('commit')); i++) {
            await editor.waitForTimeout(200);
            events = await editor.evaluate(() => window.__redactEvents);
        }
        await editor.waitForTimeout(800);
        await shot(editor, '12-editor-redacted');
        if (!events.some((e) => e === 'commit:true')) throw new Error(`no applied redaction (events: ${events.join(', ') || 'none'})`);
        const pending = await editor.evaluate(`${cap('redaction')}.getState?.()?.pendingCount ?? 0`);
        if (pending) throw new Error(`${pending} mark(s) left waiting instead of applied`);
        const text = await pdfText(await editorBytes());
        if (/SECRET/.test(text)) throw new Error('the redacted text is still in the saved file');
        if (!/KEEP THIS LINE/.test(text)) throw new Error('text outside the box was removed too');
    });
    await check('Editor', 'Undo last redaction brings the text back', async () => {
        await editor.evaluate(`${cap('commands')}.execute('purplepdf:undo-redaction')`);
        let text = '';
        for (let i = 0; i < 40 && !/SECRET/.test(text); i++) {
            await editor.waitForTimeout(250);
            try {
                text = await pdfText(await editorBytes());
            } catch {
                /* the document is being reopened */
            }
        }
        await shot(editor, '13-editor-undo');
        if (!/SECRET/.test(text)) throw new Error('the text did not come back');
    });
    await check('Editor', 'Download saves the PDF', async () => {
        const bytes = await editorBytes();
        const info = await pdfInfo(bytes);
        if (info.pages !== 5) throw new Error(`${info.pages} pages instead of 5`);
    });
    await editor.close();
    void editorReady;

    // ---- File tools that need a browser
    console.log('Tools');
    const textInfo = await pdfInfo(readFileSync(textPdf));

    await check('Tools', 'Compress', async () => {
        const page = await openTool('compress', textPdf);
        await page.waitForSelector('#compress-options:not(.hidden)', { timeout: 30000 });
        await shot(page, '20-tool-compress');
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== textInfo.pages) throw new Error(`${info.pages} pages instead of ${textInfo.pages}`);
        return `${readFileSync(textPdf).length} → ${out.bytes.length} bytes`;
    });
    await check('Tools', 'Greyscale', async () => {
        const page = await openTool('pdf-to-greyscale', textPdf);
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== textInfo.pages) throw new Error(`${info.pages} pages instead of ${textInfo.pages}`);
    });
    await check('Tools', 'Remove blank pages', async () => {
        const page = await openTool('remove-blank-pages', textPdf);
        await page.waitForSelector('#remove-blank-options:not(.hidden)', { timeout: 30000 });
        await page.waitForTimeout(1500);
        await shot(page, '21-tool-remove-blank');
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        const text = await pdfText(out.bytes);
        await page.close();
        if (info.pages !== 2) throw new Error(`${info.pages} pages left; expected 2 (the blank one removed)`);
        if (!/FIRST PAGE/.test(text) || !/THIRD PAGE/.test(text)) throw new Error('a page with text was removed');
    });
    await check('Tools', 'Crop (keeps the text)', async () => {
        const page = await openTool('cropper', textPdf);
        await page.waitForSelector('.cropper-container', { timeout: 30000 });
        await page.waitForTimeout(800);
        await closeAlert(page);
        await shot(page, '22-tool-crop');
        const out = await runAndDownload(page, '#crop-button');
        const info = await pdfInfo(out.bytes);
        const text = await pdfText(out.bytes);
        await page.close();
        const [w, h] = info.boxes[0];
        if (!(w < 595 || h < 842)) throw new Error(`page 1 is still ${w} x ${h}`);
        if (!/FIRST PAGE/.test(text)) throw new Error('text was lost');
        return `page 1 now ${w} x ${h}`;
    });
    await check('Tools', 'Crop (flatten mode)', async () => {
        const page = await openTool('cropper', textPdf);
        await page.waitForSelector('.cropper-container', { timeout: 30000 });
        await page.waitForTimeout(800);
        await closeAlert(page);
        await page.check('#destructive-crop-toggle');
        await page.check('#apply-to-all-toggle');
        const out = await runAndDownload(page, '#crop-button');
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== textInfo.pages) throw new Error(`${info.pages} pages instead of ${textInfo.pages}`);
    });
    await check('Tools', 'Compare', async () => {
        const page = await openTool('compare-pdfs');
        await page.setInputFiles('#file-input-1', textPdf);
        await page.setInputFiles('#file-input-2', changedPdf);
        await page.waitForSelector('#compare-viewer:not(.hidden)', { timeout: 30000 });
        await page.waitForTimeout(1500);
        const drawn = await page.evaluate(() =>
            ['canvas-compare-1', 'canvas-compare-2'].map((id) => {
                const c = document.getElementById(id);
                if (!c || !c.width) return false;
                const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 200 || d[i + 1] < 200) return true;
                return false;
            })
        );
        await shot(page, '23-tool-compare');
        await page.click('#view-mode-side');
        await page.waitForTimeout(500);
        await shot(page, '24-tool-compare-side');
        await page.close();
        if (!drawn[0] || !drawn[1]) throw new Error(`pages drawn: original ${drawn[0]}, revised ${drawn[1]}`);
    });
    for (const [id, ext, preview] of [
        ['pdf-to-jpg', 'jpg', '#jpg-preview'],
        ['pdf-to-png', 'png', '#png-preview'],
        ['pdf-to-webp', 'webp', '#webp-preview'],
        ['pdf-to-tiff', 'tiff', null],
        ['pdf-to-bmp', 'bmp', null],
    ]) {
        await check('Tools', `PDF to ${ext.toUpperCase()}`, async () => {
            const page = await openTool(id, textPdf);
            if (preview) await page.waitForSelector(`${preview}:not(.hidden)`, { timeout: 60000 });
            const out = await runAndDownload(page);
            await page.close();
            const zip = await JSZip.loadAsync(out.bytes);
            const files = Object.values(zip.files).filter((f) => !f.dir);
            if (files.length !== textInfo.pages) throw new Error(`${files.length} images for ${textInfo.pages} pages`);
            for (const f of files) {
                const b = Buffer.from(await f.async('uint8array'));
                if (!MAGIC[ext](b)) throw new Error(`${f.name} is not a ${ext.toUpperCase()}`);
            }
        });
    }
    await check('Tools', 'Scan to PDF (two photos)', async () => {
        const page = await openTool('scan-to-pdf', scanPng);
        await page.setInputFiles('#file-input', makePng('scan-2.png'));
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== 2) throw new Error(`${info.pages} pages for 2 photos`);
    });
    await check('Tools', 'TIFF to PDF', async () => {
        const page = await openTool('tiff-to-pdf', scanTiff);
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== 1) throw new Error(`${info.pages} pages`);
    });
    await check('Tools', 'HEIC to PDF', async () => {
        const page = await openTool('heic-to-pdf', join(root, 'scripts/fixtures/sample.heic'));
        const out = await runAndDownload(page);
        const info = await pdfInfo(out.bytes);
        await page.close();
        if (info.pages !== 1) throw new Error(`${info.pages} pages`);
    });
    await check('Tools', 'Make searchable (OCR)', async () => {
        const page = await openTool('ocr-pdf', textPdf);
        await page.waitForSelector('#ocr-options:not(.hidden)', { timeout: 15000 });
        await page.check('.lang-checkbox[value="eng"]');
        await page.click('#process-btn');
        await page.waitForSelector('#ocr-results:not(.hidden)', { timeout: 180000 });
        const text = await page.inputValue('#ocr-text-output');
        await shot(page, '25-tool-ocr');
        await page.close();
        if (!/FIRST\s+PAGE/i.test(text)) throw new Error(`read: ${JSON.stringify(text.slice(0, 60))}`);
    });
    await check('Tools', 'Sign', async () => {
        const page = await openTool('sign-pdf', textPdf);
        await page.waitForFunction(() => !!document.getElementById('type-tab-btn')?.onclick, null, { timeout: 30000 });
        await page.click('#type-tab-btn');
        await page.fill('#signature-text-input', 'Test Signer');
        await page.click('#save-type-btn');
        await page.waitForSelector('#saved-signatures-container img', { timeout: 15000 });
        await shot(page, '26-tool-sign');
        await page.close();
    });

    // ---- Every other tool, clicked in the browser
    console.log('More tools');
    const bmp = makeBmp();
    const svg = makeSvg();
    const docx = await makeDocx();
    const save = (name, bytes) => {
        const file = join(work, name);
        writeFileSync(file, bytes);
        return file;
    };
    const pdfTool = (name, id, files, { prepare, expect } = {}) =>
        check('Tools', name, async () => {
            const page = await openTool(id, files);
            await page.waitForTimeout(800);
            await closeAlert(page);
            if (prepare) await prepare(page);
            const out = await runAndDownload(page);
            await page.close();
            if (expect) return expect(out);
        });
    const pagesShouldBe = (n) => async (out) => {
        const info = await pdfInfo(out.bytes);
        if (info.pages !== n) throw new Error(`${info.pages} pages instead of ${n}`);
    };
    const textShouldHave = (...words) => async (out) => {
        const text = await pdfText(out.bytes);
        for (const w of words) if (!text.includes(w)) throw new Error(`"${w}" is not in the result`);
    };

    await pdfTool('Merge', 'merge', [textPdf, changedPdf], { expect: pagesShouldBe(4) });
    await pdfTool('Mix pages', 'alternate-merge', [textPdf, changedPdf], { expect: pagesShouldBe(4) });
    await pdfTool('Split (every page its own file)', 'split', textPdf, {
        prepare: (p) => p.selectOption('#split-mode', 'all'),
        expect: async (out) => {
            const zip = await JSZip.loadAsync(out.bytes);
            const n = Object.values(zip.files).filter((f) => !f.dir && f.name.endsWith('.pdf')).length;
            if (n !== 3) throw new Error(`${n} files instead of 3`);
        },
    });
    await pdfTool('Rotate', 'rotate', textPdf, {
        prepare: async (p) => {
            await p.waitForSelector('#rotate-all-right-btn', { state: 'visible', timeout: 30000 });
            await p.click('#rotate-all-right-btn');
        },
        expect: async (out) => {
            const info = await pdfInfo(out.bytes);
            if (!info.rotations.every((r) => r % 360 === 90)) throw new Error(`rotations: ${info.rotations.join(', ')}`);
        },
    });
    await pdfTool('Move, copy or delete pages', 'duplicate-organize', textPdf, {
        prepare: (p) => p.waitForSelector('#page-grid > *', { timeout: 30000 }),
        expect: pagesShouldBe(3),
    });
    await pdfTool('Add a blank page', 'add-blank-page', textPdf, { prepare: (p) => p.fill('#page-number', '1'), expect: pagesShouldBe(4) });
    await pdfTool('Reverse the order', 'reverse-pages', textPdf, {
        expect: async (out) => {
            const text = await pdfText(out.bytes);
            if (text.indexOf('THIRD') > text.indexOf('FIRST')) throw new Error('the order did not change');
        },
    });
    await pdfTool('Page numbers', 'add-page-numbers', textPdf, {
        expect: async (out) => {
            const text = await pdfText(out.bytes);
            if (!/\b3\b/.test(text)) throw new Error('no page number 3 in the result');
        },
    });
    await pdfTool('Header & footer', 'add-header-footer', textPdf, { prepare: (p) => p.fill('#header-center', 'HEADER-CHECK'), expect: textShouldHave('HEADER-CHECK') });
    await pdfTool('Watermark', 'add-watermark', textPdf, { prepare: (p) => p.fill('#watermark-text', 'WATERMARK-CHECK'), expect: textShouldHave('WATERMARK-CHECK') });
    await pdfTool('Make all pages the same size', 'fix-dimensions', changedPdf, {
        prepare: (p) => p.selectOption('#target-size', 'Letter'),
        expect: async (out) => {
            const [w, h] = (await pdfInfo(out.bytes)).boxes[0];
            if (w !== 612 || h !== 792) throw new Error(`page is ${w} x ${h}, not Letter`);
        },
    });
    await pdfTool('JPG, PNG or WebP to PDF', 'image-to-pdf', scanPng, { expect: pagesShouldBe(1) });
    await pdfTool('SVG to PDF', 'svg-to-pdf', svg, { expect: pagesShouldBe(1) });
    await pdfTool('BMP to PDF', 'bmp-to-pdf', bmp, { expect: pagesShouldBe(1) });
    await pdfTool('Word to PDF', 'word-to-pdf', docx, { expect: textShouldHave('WORD-HEADING-CHECK', 'The tenant pays rent') });
    await pdfTool('Text to PDF', 'txt-to-pdf', null, { prepare: (p) => p.fill('#text-input', 'TEXT-TOOL-CHECK line one'), expect: textShouldHave('TEXT-TOOL-CHECK') });
    await pdfTool('Markdown to PDF', 'md-to-pdf', null, {
        prepare: (p) => p.fill('#md-input', '# MD-HEADING-CHECK\n\nSome **bold** words.\n\n- a list item'),
        expect: textShouldHave('MD-HEADING-CHECK', 'a list item'),
    });
    await pdfTool('PDF to text', 'pdf-to-markdown', textPdf, {
        expect: async (out) => {
            if (!out.bytes.toString('utf8').includes('FIRST PAGE')) throw new Error('the text is missing');
        },
    });
    let encrypted = null;
    await pdfTool('Add a password', 'encrypt', textPdf, {
        prepare: (p) => p.fill('#password-input', 'pw-123'),
        expect: async (out) => {
            encrypted = save('locked.pdf', out.bytes);
            let opened = true;
            try {
                await PDFDocument.load(out.bytes);
            } catch {
                opened = false;
            }
            if (opened) throw new Error('the file opens without a password');
        },
    });
    if (encrypted) {
        await pdfTool('Remove a password', 'decrypt', encrypted, {
            prepare: (p) => p.fill('#password-input', 'pw-123'),
            expect: textShouldHave('FIRST PAGE'),
        });
    }
    await pdfTool('Limit printing, copying or editing', 'change-permissions', textPdf, {
        prepare: async (p) => {
            await p.fill('#new-owner-password', 'owner-123');
            await p.uncheck('#allow-copying');
        },
        expect: textShouldHave('FIRST PAGE'),
    });
    await pdfTool('Flatten', 'flatten', textPdf, { expect: pagesShouldBe(3) });
    await pdfTool('Remove comments and highlights', 'remove-annotations', editorPdf, {
        expect: async (out) => {
            const info = await pdfInfo(out.bytes);
            if (info.annots[0]) throw new Error(`${info.annots[0]} left on page 1`);
        },
    });
    await pdfTool('Remove hidden details', 'remove-metadata', textPdf, { expect: pagesShouldBe(3) });
    await pdfTool("Change title or author", 'edit-metadata', textPdf, {
        prepare: (p) => p.fill('#meta-title', 'TITLE-CHECK'),
        expect: async (out) => {
            const { title } = await pdfInfo(out.bytes);
            if (title !== 'TITLE-CHECK') throw new Error(`title is "${title}"`);
        },
    });
    await check('Tools', 'See hidden details', async () => {
        const page = await openTool('view-metadata', textPdf);
        await page.waitForSelector('#metadata-results:not(.hidden)', { timeout: 30000 });
        await page.close();
    });
    await check('Tools', 'See page sizes', async () => {
        const page = await openTool('page-dimensions', textPdf);
        await page.waitForFunction(() => document.querySelectorAll('#dimensions-table-body tr').length >= 3, null, { timeout: 30000 });
        await page.close();
    });

    // A screenshot of each main screen with a file loaded.
    console.log('Screens');
    for (const id of ['split', 'merge', 'add-watermark', 'encrypt', 'add-page-numbers']) {
        await check('Look', `Screen: ${id}`, async () => {
            const page = await openTool(id, id === 'merge' ? [textPdf, changedPdf] : textPdf);
            await page.waitForTimeout(1200);
            await closeAlert(page);
            await shot(page, `30-screen-${id}`, { fullPage: true });
            await page.close();
        });
    }

    await check('Errors', 'No script errors on any page', async () => {
        const unique = [...new Set(pageErrors)];
        if (unique.length) throw new Error(unique.join(' | '));
    });
} finally {
    await browser.close();
    server.kill();
}

// ------------------------------------------------------------------ report
const failed = results.filter((r) => !r.ok);
const lines = [
    `# Tool checks: ${results.length - failed.length} of ${results.length} passed`,
    '',
    '| | Check | Note | Seconds |',
    '|---|---|---|---|',
    ...results.map((r) => `| ${r.ok ? '✅' : '❌'} | ${r.area}: ${r.name} | ${r.note.replace(/\|/g, '/')} | ${r.seconds} |`),
    '',
];
writeFileSync(join(outDir, 'report.md'), lines.join('\n'));
writeFileSync(join(outDir, 'report.json'), JSON.stringify(results, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
if (process.env.GITHUB_ACTIONS) {
    const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
    console.log(`::notice title=Tool checks::${esc(`${results.length - failed.length} of ${results.length} passed`)}`);
    for (const r of failed.slice(0, 9)) console.log(`::warning title=${esc(`${r.area}: ${r.name}`)}::${esc(r.note)}`);
}
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
process.exit(failed.length && process.env.CHECK_TOOLS_STRICT ? 1 : 0);
