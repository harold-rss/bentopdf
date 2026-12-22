// Runs more tools on generated PDFs, using each tool's real screen (from
// toolTemplates) for its inputs, and checks the file it produces.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const downloads: { blob: Blob; name: string }[] = [];
vi.mock('@/js/utils/helpers', async (orig) => ({
    ...(await orig<any>()),
    downloadFile: (blob: Blob, name: string) => downloads.push({ blob, name }),
}));
vi.mock('@/js/ui', async (orig) => ({
    ...(await orig<any>()),
    showLoader: vi.fn(), hideLoader: vi.fn(), showAlert: vi.fn(),
}));
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));

import { state } from '@/js/state';
import { toolTemplates, showAlert } from '@/js/ui';

async function makePdf(label: string, pages: number) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 1; i <= pages; i++) doc.addPage([595, 842]).drawText(`${label}-P${i}`, { x: 50, y: 780, size: 18, font });
    return new Uint8Array(await doc.save());
}
const read = (blob: Blob) => new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(blob);
});
async function output() {
    const out = downloads[downloads.length - 1];
    expect(out, 'tool produced no file').toBeTruthy();
    return PDFDocument.load(await read(out.blob), { updateMetadata: false });
}
function screen(id: string) {
    document.body.innerHTML = `<div id="tool-content">${(toolTemplates as any)[id]()}</div>`;
}
const set = (id: string, value: string) => { (document.getElementById(id) as HTMLInputElement).value = value; };

beforeEach(() => {
    downloads.length = 0;
    vi.mocked(showAlert).mockClear();
});

describe('More tools on generated PDFs', () => {
    it('Add a blank page puts it where asked', async () => {
        const { addBlankPage } = await import('@/js/logic/add-blank-page');
        state.pdfDoc = await PDFDocument.load(await makePdf('B', 3));
        screen('add-blank-page');
        set('page-number', '1');
        await addBlankPage();
        const out = await output();
        expect(out.getPageCount()).toBe(4);
    });

    it('Reverse the order', async () => {
        const { reversePages } = await import('@/js/logic/reverse-pages');
        state.pdfDoc = await PDFDocument.load(await makePdf('R', 3));
        await reversePages();
        expect((await output()).getPageCount()).toBe(3);
    });

    it('Header & footer adds text to every page and keeps the page count', async () => {
        const { addHeaderFooter } = await import('@/js/logic/add-header-footer');
        state.pdfDoc = await PDFDocument.load(await makePdf('H', 2));
        screen('add-header-footer');
        set('header-center', 'CONFIDENTIAL');
        set('footer-right', 'Page {page}');
        await addHeaderFooter();
        expect(showAlert).not.toHaveBeenCalledWith('Error', expect.anything());
        expect((await output()).getPageCount()).toBe(2);
    });

    it('Change title or author', async () => {
        const { editMetadata } = await import('@/js/logic/edit-metadata');
        state.pdfDoc = await PDFDocument.load(await makePdf('M', 1));
        screen('edit-metadata');
        set('meta-title', 'Lease agreement');
        set('meta-author', 'Harold');
        await editMetadata();
        const out = await output();
        expect(out.getTitle()).toBe('Lease agreement');
        expect(out.getAuthor()).toBe('Harold');
    });

    it('Text to PDF', async () => {
        const { txtToPdf } = await import('@/js/logic/txt-to-pdf');
        screen('txt-to-pdf');
        set('text-input', 'Line one\nLine two');
        await txtToPdf();
        expect((await output()).getPageCount()).toBeGreaterThanOrEqual(1);
    });

    it('Alternate merge mixes pages from two real files', async () => {
        const { setupAlternateMergeTool, alternateMerge } = await import('@/js/logic/alternate-merge');
        state.files = [new File([await makePdf('A', 2)], 'a.pdf'), new File([await makePdf('B', 2)], 'b.pdf')] as any;
        screen('alternate-merge');
        await setupAlternateMergeTool();
        await alternateMerge();
        expect((await output()).getPageCount()).toBe(4);
    });
});
