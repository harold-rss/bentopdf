// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { blocksToPdf, docxToBlocks, markdownToBlocks } from '@/js/utils/simple-doc';

async function textOf(bytes: Uint8Array) {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true, verbosity: 0 }).promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((it: any) => it.str).join(' ') + '\n';
    return text;
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
async function makeDocx(body: string) {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`);
    return zip.generateAsync({ type: 'uint8array' });
}
const p = (text: string, style = '', run = '') =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r>${run ? `<w:rPr>${run}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

describe('Markdown to PDF', () => {
    it('reads headings, lists, quotes, code and bold words', () => {
        const blocks = markdownToBlocks('# Title\n\nSome **bold** and *italic* text\nsame paragraph.\n\n- one\n- two\n1. first\n> quoted\n\n```\ncode line\n```\n---');
        expect(blocks.map((b) => b.kind)).toEqual(['h1', 'p', 'li', 'li', 'li', 'quote', 'code', 'hr']);
        expect(blocks[1].runs.find((r) => r.bold)?.text).toBe('bold');
        expect(blocks[1].runs.map((r) => r.text).join('')).toBe('Some bold and italic text same paragraph.');
        expect(blocks[4].number).toBe(1);
    });

    it('makes a PDF with the text, across pages when long', async () => {
        const md = '# Contract notes\n\n' + Array.from({ length: 80 }, (_, i) => `- Point ${i + 1} with “quotes”, € and a very long word ${'x'.repeat(120)}`).join('\n');
        const bytes = await blocksToPdf(markdownToBlocks(md));
        const doc = await PDFDocument.load(bytes);
        expect(doc.getPageCount()).toBeGreaterThan(2);
        const text = await textOf(bytes);
        expect(text).toContain('Contract notes');
        expect(text).toContain('Point 80');
    }, 30000);
});

describe('Word to PDF', () => {
    it('reads headings, bold words, lists and tables from a .docx', async () => {
        const docx = await makeDocx(
            p('Lease agreement', 'Title') +
                p('Parties', 'Heading2') +
                p('The tenant pays rent.', '', '<w:b/>') +
                `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>First item</w:t></w:r></w:p>` +
                `<w:tbl><w:tr><w:tc>${p('Name')}</w:tc><w:tc>${p('Amount')}</w:tc></w:tr></w:tbl>`
        );
        const blocks = await docxToBlocks(docx);
        expect(blocks.map((b) => b.kind)).toEqual(['h1', 'h2', 'p', 'li', 'p']);
        expect(blocks[2].runs[0].bold).toBe(true);
        expect(blocks[4].runs[0].text).toContain('Name');
        const text = await textOf(await blocksToPdf(blocks));
        expect(text).toContain('Lease agreement');
        expect(text).toContain('The tenant pays rent.');
        expect(text).toContain('First item');
    });

    it('says clearly when the file is not a Word document', async () => {
        const zip = new JSZip();
        zip.file('hello.txt', 'hi');
        await expect(docxToBlocks(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow('not a Word');
    });
});
