// Turns simple documents (Markdown text, Word .docx files) into a PDF with
// real, selectable text. Headings, paragraphs, lists, quotes, code and
// bold/italic words are kept. Pictures and exact page layout are not.
import JSZip from 'jszip';
import { PDFDocument, PDFFont, StandardFonts, rgb, PageSizes } from 'pdf-lib';

export type Run = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
export type Block = {
    kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'code' | 'quote' | 'hr';
    runs: Run[];
    /** For numbered list items: the number to show. */
    number?: number;
    /** List nesting, 0 for the outer list. */
    level?: number;
};

// ------------------------------------------------------------------ Markdown

function inlineRuns(text: string): Run[] {
    const runs: Run[] = [];
    // Links keep their words only.
    const source = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    const pattern = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`)/g;
    let last = 0;
    for (const match of source.matchAll(pattern)) {
        if (match.index! > last) runs.push({ text: source.slice(last, match.index) });
        const token = match[0];
        if (token.startsWith('***')) runs.push({ text: token.slice(3, -3), bold: true, italic: true });
        else if (token.startsWith('**') || token.startsWith('__')) runs.push({ text: token.slice(2, -2), bold: true });
        else if (token.startsWith('`')) runs.push({ text: token.slice(1, -1), code: true });
        else runs.push({ text: token.slice(1, -1), italic: true });
        last = match.index! + token.length;
    }
    if (last < source.length) runs.push({ text: source.slice(last) });
    return runs.filter((r) => r.text.length > 0);
}

export function markdownToBlocks(markdown: string): Block[] {
    const blocks: Block[] = [];
    const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
    let paragraph: string[] = [];
    const flush = () => {
        if (paragraph.length) blocks.push({ kind: 'p', runs: inlineRuns(paragraph.join(' ')) });
        paragraph = [];
    };
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (/^(```|~~~)/.test(trimmed)) {
            flush();
            const fence = trimmed.slice(0, 3);
            const code: string[] = [];
            for (i++; i < lines.length && !lines[i].trim().startsWith(fence); i++) code.push(lines[i]);
            blocks.push({ kind: 'code', runs: [{ text: code.join('\n'), code: true }] });
            continue;
        }
        if (!trimmed) {
            flush();
            continue;
        }
        const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(trimmed);
        if (heading) {
            flush();
            const kind = heading[1].length === 1 ? 'h1' : heading[1].length === 2 ? 'h2' : 'h3';
            blocks.push({ kind, runs: inlineRuns(heading[2]) });
            continue;
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
            flush();
            blocks.push({ kind: 'hr', runs: [] });
            continue;
        }
        const level = Math.min(3, Math.floor((line.length - line.trimStart().length) / 2));
        const bullet = /^[-*+]\s+(.*)$/.exec(trimmed);
        if (bullet) {
            flush();
            blocks.push({ kind: 'li', runs: inlineRuns(bullet[1].replace(/^\[( |x|X)\]\s+/, '')), level });
            continue;
        }
        const numbered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
        if (numbered) {
            flush();
            blocks.push({ kind: 'li', runs: inlineRuns(numbered[2]), number: Number(numbered[1]), level });
            continue;
        }
        if (trimmed.startsWith('>')) {
            flush();
            blocks.push({ kind: 'quote', runs: inlineRuns(trimmed.replace(/^>\s?/, '')) });
            continue;
        }
        paragraph.push(trimmed);
    }
    flush();
    return blocks;
}

// --------------------------------------------------------------- Word (.docx)

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function isOn(props: Element | null, name: string): boolean {
    const el = props ? Array.from(props.children).find((c) => c.localName === name) : undefined;
    if (!el) return false;
    const val = el.getAttributeNS(W, 'val') ?? el.getAttribute('w:val');
    return val === null || !['0', 'false', 'none'].includes(val);
}

function child(el: Element, name: string): Element | null {
    return Array.from(el.children).find((c) => c.localName === name) ?? null;
}

function paragraphRuns(p: Element): Run[] {
    const runs: Run[] = [];
    const walk = (node: Element) => {
        for (const el of Array.from(node.children)) {
            if (el.localName === 'r') {
                const props = child(el, 'rPr');
                const bold = isOn(props, 'b');
                const italic = isOn(props, 'i');
                let text = '';
                for (const part of Array.from(el.children)) {
                    if (part.localName === 't') text += part.textContent ?? '';
                    else if (part.localName === 'tab') text += '    ';
                    else if (part.localName === 'br' || part.localName === 'cr') text += '\n';
                    else if (part.localName === 'noBreakHyphen') text += '-';
                }
                if (text) runs.push({ text, bold, italic });
            } else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(el.localName)) {
                walk(el);
            }
        }
    };
    walk(p);
    return runs;
}

function paragraphBlock(p: Element, numbers: Map<string, number>): Block | null {
    const props = child(p, 'pPr');
    const style = (props && child(props, 'pStyle')?.getAttributeNS(W, 'val')) || (props && child(props, 'pStyle')?.getAttribute('w:val')) || '';
    const runs = paragraphRuns(p);
    if (!runs.some((r) => r.text.trim())) return null;
    const s = style.toLowerCase();
    if (s === 'title' || s === 'heading1') return { kind: 'h1', runs };
    if (s === 'subtitle' || s === 'heading2') return { kind: 'h2', runs };
    if (/^heading[3-9]$/.test(s)) return { kind: 'h3', runs };
    if (s.includes('quote')) return { kind: 'quote', runs };
    const numPr = props && child(props, 'numPr');
    if (numPr || s.includes('list')) {
        const level = Number(numPr && (child(numPr, 'ilvl')?.getAttributeNS(W, 'val') ?? child(numPr, 'ilvl')?.getAttribute('w:val'))) || 0;
        const listId = (numPr && (child(numPr, 'numId')?.getAttributeNS(W, 'val') ?? child(numPr, 'numId')?.getAttribute('w:val'))) || style;
        // Word decides bullets or numbers in another part of the file; a
        // style or list name with "number" in it is the usual sign.
        if (s.includes('number')) {
            const key = `${listId}:${level}`;
            const n = (numbers.get(key) ?? 0) + 1;
            numbers.set(key, n);
            return { kind: 'li', runs, number: n, level: Math.min(level, 3) };
        }
        return { kind: 'li', runs, level: Math.min(level, 3) };
    }
    return { kind: 'p', runs };
}

export async function docxToBlocks(data: ArrayBuffer | Uint8Array): Promise<Block[]> {
    const zip = await JSZip.loadAsync(data);
    const file = zip.file('word/document.xml');
    if (!file) throw new Error('This is not a Word (.docx) document.');
    const xml = new DOMParser().parseFromString(await file.async('string'), 'application/xml');
    const body = Array.from(xml.getElementsByTagNameNS(W, 'body'))[0];
    if (!body) throw new Error('This Word document has no text.');
    const blocks: Block[] = [];
    const numbers = new Map<string, number>();
    const visit = (node: Element) => {
        for (const el of Array.from(node.children)) {
            if (el.localName === 'p') {
                const block = paragraphBlock(el, numbers);
                if (block) blocks.push(block);
            } else if (el.localName === 'tbl') {
                // Each table row becomes one line, cells separated by bars.
                for (const row of Array.from(el.children).filter((c) => c.localName === 'tr')) {
                    const cells = Array.from(row.children)
                        .filter((c) => c.localName === 'tc')
                        .map((cell) =>
                            Array.from(cell.getElementsByTagNameNS(W, 'p'))
                                .map((p) => paragraphRuns(p).map((r) => r.text).join(''))
                                .join(' ')
                                .trim()
                        );
                    if (cells.some(Boolean)) blocks.push({ kind: 'p', runs: [{ text: cells.join('   |   ') }] });
                }
            } else if (el.localName === 'sdt' || el.localName === 'sdtContent') {
                visit(el);
            }
        }
    };
    visit(body);
    return blocks;
}

// ------------------------------------------------------------------- the PDF

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont; mono: PDFFont };
export type PageOptions = { size?: [number, number]; margin?: number };

/** Characters the built-in PDF fonts cannot draw become close look-alikes or "?". */
const SWAPS: Record<string, string> = { '\u2010': '-', '\u2011': '-', '\u2212': '-', '\u00a0': ' ', '\u2009': ' ', '\u202f': ' ', '\u2610': '[ ]', '\u2611': '[x]', '\u2192': '->', '\u2190': '<-' };
const canDraw = new WeakMap<PDFFont, Map<string, boolean>>();
function drawable(text: string, font: PDFFont): string {
    let known = canDraw.get(font);
    if (!known) canDraw.set(font, (known = new Map()));
    let out = '';
    for (const ch of text) {
        const c = SWAPS[ch] ?? ch;
        if (c.charCodeAt(0) < 127 && c.length === 1) {
            out += c;
            continue;
        }
        let ok = known.get(c);
        if (ok === undefined) {
            try {
                font.encodeText(c);
                ok = true;
            } catch {
                ok = false;
            }
            known.set(c, ok);
        }
        out += ok ? c : '?';
    }
    return out;
}

export async function blocksToPdf(blocks: Block[], options: PageOptions = {}): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const fonts: Fonts = {
        regular: await doc.embedFont(StandardFonts.Helvetica),
        bold: await doc.embedFont(StandardFonts.HelveticaBold),
        italic: await doc.embedFont(StandardFonts.HelveticaOblique),
        boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
        mono: await doc.embedFont(StandardFonts.Courier),
    };
    const [pageWidth, pageHeight] = options.size ?? PageSizes.A4;
    const margin = options.margin ?? 56;
    let page = doc.addPage([pageWidth, pageHeight]);
    let y = pageHeight - margin;
    const newPage = () => {
        page = doc.addPage([pageWidth, pageHeight]);
        y = pageHeight - margin;
    };
    const fontFor = (run: Run) =>
        run.code ? fonts.mono : run.bold && run.italic ? fonts.boldItalic : run.bold ? fonts.bold : run.italic ? fonts.italic : fonts.regular;

    // Lays out runs as wrapped lines between x and the right margin.
    const writeRuns = (runs: Run[], x: number, size: number, gap: number, forceBold = false, color = rgb(0.1, 0.1, 0.1)) => {
        const lineHeight = size * 1.35;
        const right = pageWidth - margin;
        type Piece = { text: string; font: PDFFont; width: number };
        let line: Piece[] = [];
        let lineWidth = 0;
        const emit = () => {
            if (y - lineHeight < margin) newPage();
            y -= size;
            // Words in the same font are drawn as one piece of text, so the
            // PDF's text reads (and searches and copies) as a normal sentence.
            let cx = x;
            for (let i = 0; i < line.length; ) {
                let text = '';
                const font = line[i].font;
                const start = cx;
                for (; i < line.length && line[i].font === font; i++) {
                    text += line[i].text;
                    cx += line[i].width;
                }
                if (text.trim()) page.drawText(text, { x: start, y, size, font, color });
            }
            y -= lineHeight - size;
            line = [];
            lineWidth = 0;
        };
        for (const run of runs) {
            const font = forceBold && !run.code ? (run.italic ? fonts.boldItalic : fonts.bold) : fontFor(run);
            const parts = drawable(run.text, font).split(/(\n|\s+)/);
            for (const part of parts) {
                if (part === '\n') {
                    emit();
                    continue;
                }
                if (!part) continue;
                const isSpace = /^\s+$/.test(part);
                if (isSpace && line.length === 0) continue;
                let width = font.widthOfTextAtSize(isSpace ? ' ' : part, size);
                if (!isSpace && lineWidth + width > right - x && line.length) {
                    while (line.length && /^\s+$/.test(line[line.length - 1].text)) lineWidth -= line.pop()!.width;
                    emit();
                }
                // A single word wider than the line is cut into pieces.
                let text = isSpace ? ' ' : part;
                while (!isSpace && width > right - x) {
                    // The longest start of the word that fits the line.
                    let lo = 1;
                    let hi = text.length - 1;
                    while (lo < hi) {
                        const mid = Math.ceil((lo + hi) / 2);
                        if (font.widthOfTextAtSize(text.slice(0, mid), size) <= right - x) lo = mid;
                        else hi = mid - 1;
                    }
                    const cut = lo;
                    line.push({ text: text.slice(0, cut), font, width: font.widthOfTextAtSize(text.slice(0, cut), size) });
                    emit();
                    text = text.slice(cut);
                    width = font.widthOfTextAtSize(text, size);
                }
                line.push({ text, font, width });
                lineWidth += width;
            }
        }
        if (line.length) emit();
        y -= gap;
    };

    for (const block of blocks) {
        switch (block.kind) {
            case 'h1':
                y -= 6;
                writeRuns(block.runs, margin, 22, 8, true);
                break;
            case 'h2':
                y -= 4;
                writeRuns(block.runs, margin, 17, 6, true);
                break;
            case 'h3':
                writeRuns(block.runs, margin, 13.5, 5, true);
                break;
            case 'li': {
                const indent = margin + 14 + (block.level ?? 0) * 16;
                const marker = block.number !== undefined ? `${block.number}.` : '\u2022';
                if (y - 15 < margin) newPage();
                page.drawText(marker, { x: indent - 13, y: y - 11, size: 11, font: fonts.regular, color: rgb(0.1, 0.1, 0.1) });
                writeRuns(block.runs, indent + (block.number !== undefined && block.number > 9 ? 6 : 0), 11, 3);
                break;
            }
            case 'quote': {
                const top = y;
                const startPage = page;
                writeRuns(block.runs, margin + 16, 11, 0, false, rgb(0.35, 0.35, 0.35));
                const bottom = Math.max(y, margin);
                if (page === startPage && top > bottom) page.drawRectangle({ x: margin + 4, y: bottom, width: 3, height: Math.min(top - bottom, pageHeight), color: rgb(0.75, 0.75, 0.75) });
                y -= 8;
                break;
            }
            case 'code':
                writeRuns(block.runs, margin + 8, 9.5, 8);
                break;
            case 'hr':
                if (y - 16 < margin) newPage();
                y -= 8;
                page.drawLine({ start: { x: margin, y }, end: { x: pageWidth - margin, y }, thickness: 0.75, color: rgb(0.7, 0.7, 0.7) });
                y -= 10;
                break;
            default:
                writeRuns(block.runs, margin, 11, 8);
        }
    }
    return doc.save();
}
