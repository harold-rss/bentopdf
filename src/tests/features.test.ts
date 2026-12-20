// End-to-end checks of the PDF tools on generated PDFs. Each test builds real
// PDFs with pdf-lib, runs a tool's own logic on them, and inspects the file
// the tool would have downloaded.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as PDFLib from 'pdf-lib';
import {
    PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, StandardFonts,
    decodePDFRawStream,
} from 'pdf-lib';

const downloads: { blob: Blob; name: string }[] = [];
vi.mock('@/js/utils/helpers', async (orig) => ({
    ...(await orig<any>()),
    downloadFile: (blob: Blob, name: string) => downloads.push({ blob, name }),
}));
vi.mock('@/js/ui', () => ({ showLoader: vi.fn(), hideLoader: vi.fn(), showAlert: vi.fn() }));
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
vi.mock('sortablejs', () => ({ default: { create: () => ({ destroy() {} }) } }));

import { state } from '@/js/state';
import { showAlert } from '@/js/ui';

// ---------- helpers ----------

async function makePdf(label: string, pages: number, extra?: (doc: PDFDocument) => Promise<void> | void) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 1; i <= pages; i++) {
        const page = doc.addPage([595, 842]);
        page.drawText(`${label}-P${i}`, { x: 50, y: 780, size: 18, font });
    }
    if (extra) await extra(doc);
    return new Uint8Array(await doc.save());
}

async function lastOutput() {
    const out = downloads[downloads.length - 1];
    expect(out, 'tool produced no file').toBeTruthy();
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reject;
        reader.readAsArrayBuffer(out.blob);
    });
    return PDFDocument.load(bytes, { updateMetadata: false });
}

// Every decoded content stream on a page (including form XObjects it uses).
function pageText(doc: PDFDocument, index: number): string {
    const page = doc.getPage(index);
    const seen = new Set<any>();
    const parts: string[] = [];
    const collect = (obj: any) => {
        obj = doc.context.lookup(obj);
        if (!obj || seen.has(obj)) return;
        seen.add(obj);
        if (obj instanceof PDFArray) return obj.asArray().forEach(collect);
        if (obj instanceof PDFRawStream) {
            try { parts.push(Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1')); } catch { /* image etc. */ }
            const res = obj.dict.lookup(PDFName.of('Resources'));
            if (res instanceof PDFDict) collect(res.lookup(PDFName.of('XObject')));
            return;
        }
        if (obj instanceof PDFDict) obj.values().forEach(collect);
    };
    collect(page.node.get(PDFName.of('Contents')));
    collect((page.node.Resources() as PDFDict | undefined)?.lookup(PDFName.of('XObject')));
    return parts.join('\n');
}

// pdf-lib writes standard-font text as hex strings, so look for both forms.
function hasText(doc: PDFDocument, index: number, text: string) {
    const raw = pageText(doc, index);
    const hex = Buffer.from(text, 'latin1').toString('hex');
    return raw.includes(text) || raw.toLowerCase().includes(hex);
}

function annots(doc: PDFDocument, index: number) {
    const a = doc.getPage(index).node.Annots();
    return a ? a.asArray().map(r => doc.context.lookup(r) as PDFDict) : [];
}
const subtype = (a: PDFDict) => a.get(PDFName.of('Subtype'))?.toString();

function addSquareAnnot(doc: PDFDocument, pageIndex: number, note: string) {
    const page = doc.getPage(pageIndex);
    // Its appearance shows the note's text, so flattening can be checked.
    const ap = doc.context.register(doc.context.stream(
        `BT /F1 10 Tf 5 5 Td (${note}) Tj ET`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 100] }));
    const annot = doc.context.obj({
        Type: 'Annot', Subtype: 'Square', Rect: [100, 100, 200, 200],
        Contents: PDFLib.PDFString.of(note), C: [1, 0, 0], AP: { N: ap },
    });
    page.node.addAnnot(doc.context.register(annot));
}

async function load(bytes: Uint8Array) {
    state.pdfDoc = await PDFDocument.load(bytes);
}

beforeEach(() => {
    downloads.length = 0;
    vi.mocked(showAlert).mockClear();
    document.body.innerHTML = '';
});

// ---------- merge ----------

describe('Merge', () => {
    async function runMerge(files: File[], ranges: Record<number, string> = {}) {
        const { setupMergeTool, merge } = await import('@/js/logic/merge');
        document.body.innerHTML = `
          <div id="merge-options" class="hidden"></div><button id="process-btn"></button>
          <button id="file-mode-btn"></button><button id="page-mode-btn"></button>
          <div id="file-mode-panel"></div><div id="page-mode-panel"></div>
          <ul id="file-list"></ul><div id="page-merge-preview"></div>`;
        state.files = files as any;
        await setupMergeTool();
        for (const [name, value] of Object.entries(ranges)) {
            (document.getElementById(`range-${name}`) as HTMLInputElement).value = value;
        }
        await merge();
        return lastOutput();
    }

    it('joins files in list order and honours page ranges', async () => {
        const a = new File([await makePdf('A', 3)], 'a.pdf');
        const b = new File([await makePdf('B', 2)], 'b.pdf');
        const out = await runMerge([a, b], { 0: '1,3' });
        expect(out.getPageCount()).toBe(4);
        expect(hasText(out, 0, 'A-P1')).toBe(true);
        expect(hasText(out, 1, 'A-P3')).toBe(true);
        expect(hasText(out, 2, 'B-P1')).toBe(true);
        expect(hasText(out, 3, 'B-P2')).toBe(true);
    });

    it('refuses a range with no valid pages instead of merging every page', async () => {
        const a = new File([await makePdf('A', 3)], 'a.pdf');
        const { setupMergeTool, merge } = await import('@/js/logic/merge');
        await runMerge([a]);
        downloads.length = 0;
        (document.getElementById('range-0') as HTMLInputElement).value = '7-9';
        await merge();
        expect(downloads).toHaveLength(0);
        expect(showAlert).toHaveBeenCalledWith('Invalid Range', expect.any(String));
        void setupMergeTool;
    });

    it('keeps both files when two have the same name', async () => {
        const one = new File([await makePdf('ONE', 1)], 'contract.pdf');
        const two = new File([await makePdf('TWO', 1)], 'contract.pdf');
        const out = await runMerge([one, two]);
        expect(out.getPageCount()).toBe(2);
        expect(hasText(out, 0, 'ONE-P1')).toBe(true);
        expect(hasText(out, 1, 'TWO-P1')).toBe(true);
    });

    it('uses the new file, not a cached one, when a file name is reused', async () => {
        await runMerge([new File([await makePdf('OLD', 1)], 'scan.pdf')]);
        const out = await runMerge([new File([await makePdf('NEW', 1)], 'scan.pdf')]);
        expect(hasText(out, 0, 'NEW-P1')).toBe(true);
    });
});

// ---------- page edits ----------

describe('Delete pages', () => {
    it('removes exactly the pages asked for', async () => {
        const { deletePages } = await import('@/js/logic/delete-pages');
        await load(await makePdf('D', 5));
        document.body.innerHTML = `<input id="pages-to-delete" value="2,4-5">`;
        await deletePages();
        const out = await lastOutput();
        expect(out.getPageCount()).toBe(2);
        expect(hasText(out, 0, 'D-P1')).toBe(true);
        expect(hasText(out, 1, 'D-P3')).toBe(true);
    });
});

describe('Rotate', () => {
    it('gives the same result when Apply is pressed twice', async () => {
        const { rotate } = await import('@/js/logic/rotate');
        await load(await makePdf('R', 2));
        document.body.innerHTML = `<div class="page-rotator-item" data-page-index="0" data-rotation="90"></div>`;
        await rotate();
        await rotate();
        const out = await lastOutput();
        expect(out.getPage(0).getRotation().angle).toBe(90);
        expect(out.getPage(1).getRotation().angle).toBe(0);
    });
});

describe('Add page numbers', () => {
    it('does not stamp numbers twice when run twice', async () => {
        const { addPageNumbers } = await import('@/js/logic/add-page-numbers');
        await load(await makePdf('N', 2));
        document.body.innerHTML = `
          <select id="position"><option value="bottom-center" selected></option></select>
          <input id="font-size" value="12">
          <select id="number-format"><option value="default" selected></option></select>
          <input id="text-color" value="#000000">`;
        await addPageNumbers();
        const once = pageText(await lastOutput(), 0);
        await addPageNumbers();
        const twice = pageText(await lastOutput(), 0);
        expect(twice.split(' Tj').length).toBe(once.split(' Tj').length);
    });
});

// ---------- flatten ----------

describe('Flatten', () => {
    async function formPdf() {
        return makePdf('F', 1, (doc) => {
            const field = doc.getForm().createTextField('name');
            field.setText('FIELD-VALUE');
            field.addToPage(doc.getPage(0), { x: 50, y: 600, width: 200, height: 24 });
            addSquareAnnot(doc, 0, 'REVIEW-NOTE');
        });
    }

    it('turns form fields into page content', async () => {
        const { flatten } = await import('@/js/logic/flatten');
        await load(await formPdf());
        await flatten();
        const out = await lastOutput();
        expect(out.getForm().getFields()).toHaveLength(0);
        expect(annots(out, 0).filter(a => subtype(a) === '/Widget')).toHaveLength(0);
        expect(hasText(out, 0, 'FIELD-VALUE')).toBe(true);
    });

    it('also flattens annotations, as the tool says', async () => {
        const { flatten } = await import('@/js/logic/flatten');
        await load(await formPdf());
        await flatten();
        const out = await lastOutput();
        expect(annots(out, 0).map(subtype)).toEqual([]);
        expect(hasText(out, 0, 'REVIEW-NOTE')).toBe(true);
    });

    it('leaves the file with no broken references', async () => {
        const { flatten } = await import('@/js/logic/flatten');
        await load(await formPdf());
        await flatten();
        const out = await lastOutput();
        const refs = out.getPage(0).node.Annots()?.asArray() ?? [];
        refs.forEach(r => expect(out.context.lookup(r)).toBeTruthy());
        expect(out.catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
    });

    it('works on a PDF with no form', async () => {
        const { flatten } = await import('@/js/logic/flatten');
        await load(await makePdf('NOFORM', 1));
        await flatten();
        expect(downloads).toHaveLength(1);
    });
});

// ---------- metadata and annotations ----------

describe('Remove metadata', () => {
    it('removes XMP metadata as well as the Info dictionary', async () => {
        const { removeMetadata } = await import('@/js/logic/remove-metadata');
        await load(await makePdf('M', 1, (doc) => {
            doc.setAuthor('Jane Author');
            const xmp = doc.context.stream('<x:xmpmeta>Jane Author</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
            doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmp));
        }));
        await removeMetadata();
        const out = await lastOutput();
        expect(out.getAuthor() || '').toBe('');
        expect(out.catalog.get(PDFName.of('Metadata'))).toBeUndefined();
    });
});

describe('Remove annotations', () => {
    it('removes the chosen annotation type', async () => {
        const { removeAnnotations } = await import('@/js/logic/remove-annotations');
        await load(await makePdf('A', 1, (doc) => addSquareAnnot(doc, 0, 'NOTE')));
        document.body.innerHTML = `
          <input type="radio" name="page-scope" value="all" checked>
          <input type="checkbox" class="annot-checkbox" value="Square" checked>`;
        await removeAnnotations();
        const out = await lastOutput();
        expect(annots(out, 0)).toHaveLength(0);
    });
});

describe('Page selection in tools', () => {
    it('Delete pages reads "5-3" and "4-" and refuses pages that do not exist', async () => {
        const { deletePages } = await import('@/js/logic/delete-pages');
        await load(await makePdf('S', 6));
        document.body.innerHTML = `<input id="pages-to-delete" value="3-2, 6-">`;
        await deletePages();
        const out = await lastOutput();
        expect(out.getPageCount()).toBe(3);
        expect(hasText(out, 2, 'S-P5')).toBe(true);

        downloads.length = 0;
        document.body.innerHTML = `<input id="pages-to-delete" value="2, 9">`;
        await deletePages();
        expect(downloads).toHaveLength(0);
        expect(showAlert).toHaveBeenCalledWith('Invalid Pages', expect.stringContaining('"9"'));
    });
});

describe('Encrypt, Decrypt and Change Permissions', () => {
    async function toolBytes() {
        const out = downloads[downloads.length - 1];
        return new Uint8Array(await new Promise<ArrayBuffer>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.readAsArrayBuffer(out.blob);
        }));
    }

    it('encrypts with a password and keeps the text, and Decrypt gets it back', async () => {
        const { encrypt } = await import('@/js/logic/encrypt');
        const { decrypt } = await import('@/js/logic/decrypt');
        state.files = [new File([await makePdf('LOCKED', 2)], 'c.pdf')] as any;
        document.body.innerHTML = `<input id="password-input" value="s3cret">`;
        await encrypt();
        const encrypted = await toolBytes();
        await expect(PDFDocument.load(encrypted)).rejects.toThrow(/encrypted/i);

        state.files = [new File([encrypted], 'c.pdf')] as any;
        document.body.innerHTML = `<input id="password-input" value="wrong">`;
        await decrypt();
        expect(showAlert).toHaveBeenCalledWith('Incorrect Password', expect.any(String));

        document.body.innerHTML = `<input id="password-input" value="s3cret">`;
        await decrypt();
        const out = await lastOutput();
        expect(out.isEncrypted).toBe(false);
        expect(out.getPageCount()).toBe(2);
        expect(hasText(out, 1, 'LOCKED-P2')).toBe(true);
    });

    it('Change Permissions restricts with an owner password, and Decrypt opens it with no password', async () => {
        const { changePermissions } = await import('@/js/logic/change-permissions');
        const { decrypt } = await import('@/js/logic/decrypt');
        state.files = [new File([await makePdf('PERM', 1)], 'p.pdf')] as any;
        const box = (id: string, on: boolean) => `<input type="checkbox" id="${id}" ${on ? 'checked' : ''}>`;
        document.body.innerHTML = `
          <input id="current-password" value=""><input id="new-user-password" value="">
          <input id="new-owner-password" value="owner1">
          ${box('allow-printing', true)}${box('allow-copying', false)}${box('allow-modifying', false)}
          ${box('allow-annotating', true)}${box('allow-filling-forms', true)}
          ${box('allow-content-accessibility', true)}${box('allow-document-assembly', true)}`;
        await changePermissions();
        const restricted = await toolBytes();
        await expect(PDFDocument.load(restricted)).rejects.toThrow(/encrypted/i);

        state.files = [new File([restricted], 'p.pdf')] as any;
        document.body.innerHTML = `<input id="password-input" value="">`;
        await decrypt();
        const out = await lastOutput();
        expect(out.isEncrypted).toBe(false);
        expect(hasText(out, 0, 'PERM-P1')).toBe(true);
    });
});

describe('Crop (keep quality)', () => {
    it('crops the area seen on a page turned 90 degrees', async () => {
        const { performMetadataCrop } = await import('@/js/logic/cropper');
        const doc = await PDFDocument.create();
        doc.addPage([100, 200]).setRotation(PDFLib.degrees(90));
        // Top-left quarter of the turned preview.
        await performMetadataCrop(doc, { 1: { x: 0, y: 0, width: 0.5, height: 0.5 } });
        const box = doc.getPage(0).getCropBox();
        expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 50, 100]);
    });

    it('measures from an existing crop box', async () => {
        const { performMetadataCrop } = await import('@/js/logic/cropper');
        const doc = await PDFDocument.create();
        doc.addPage([100, 200]).setCropBox(10, 20, 80, 160);
        await performMetadataCrop(doc, { 1: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } });
        const box = doc.getPage(0).getCropBox();
        expect([box.x, box.y, box.width, box.height]).toEqual([30, 60, 40, 80]);
    });
});

describe('Change background colour', () => {
    it('keeps links, form fields and page rotation', async () => {
        const { changeBackgroundColor } = await import('@/js/logic/change-background-color');
        await load(await makePdf('BG', 1, (doc) => {
            doc.getPage(0).setRotation(PDFLib.degrees(90));
            const field = doc.getForm().createTextField('name');
            field.addToPage(doc.getPage(0), { x: 50, y: 600, width: 200, height: 24 });
        }));
        document.body.innerHTML = `<input id="background-color" value="#ffeecc">`;
        await changeBackgroundColor();
        const out = await lastOutput();
        expect(out.getPage(0).getRotation().angle).toBe(90);
        expect(out.getForm().getFields()).toHaveLength(1);
        expect(hasText(out, 0, 'BG-P1')).toBe(true);
    });
});

describe('Photos to PDF', () => {
    // A 1x1 JPEG header with an EXIF orientation tag (big-endian TIFF).
    function jpegWithOrientation(value: number) {
        const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0];
        const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
        const len = app1.length + 2;
        return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff, ...app1, 0xff, 0xda, 0, 2]);
    }

    it('reads the EXIF orientation of a phone photo', async () => {
        const { jpegOrientation } = await import('@/js/utils/helpers');
        expect(jpegOrientation(jpegWithOrientation(6))).toBe(6);
        expect(jpegOrientation(jpegWithOrientation(3))).toBe(3);
        expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe(1);
    });

    it('turns a sideways photo upright on a page of the right shape', async () => {
        const { addUprightImagePage } = await import('@/js/utils/helpers');
        const doc = await PDFDocument.create();
        const fake = { width: 400, height: 300 } as any;
        // drawImage needs a real image; check the page shape only.
        const page = doc.addPage();
        vi.spyOn(doc, 'addPage').mockImplementation(((size: [number, number]) => {
            page.setSize(size[0], size[1]);
            (page as any).drawImage = vi.fn();
            return page;
        }) as any);
        addUprightImagePage(doc, fake, 6);
        expect([page.getWidth(), page.getHeight()]).toEqual([300, 400]);
        expect((page as any).drawImage).toHaveBeenCalledWith(fake, expect.objectContaining({ x: 0, y: 400 }));
    });
});

describe('Split', () => {
    async function zipEntries() {
        const out = downloads[downloads.length - 1];
        const bytes = await new Promise<ArrayBuffer>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.readAsArrayBuffer(out.blob);
        });
        const JSZip = (await import('jszip')).default;
        const zip = await JSZip.loadAsync(bytes);
        const files: Record<string, number> = {};
        for (const name of Object.keys(zip.files).sort()) {
            files[name] = (await PDFDocument.load(await zip.files[name].async('uint8array'))).getPageCount();
        }
        return { name: out.name, files };
    }
    const splitDom = (mode: string, extra = '') => {
        document.body.innerHTML = `<select id="split-mode"><option value="${mode}" selected></option></select>${extra}`;
    };

    it('makes each typed part its own file', async () => {
        const { split } = await import('@/js/logic/split');
        await load(await makePdf('SP', 7));
        splitDom('range', `<input id="page-range" value="1-3, 4-6, 7">`);
        await split();
        expect(await zipEntries()).toEqual({
            name: 'split-pdf.zip',
            files: { 'page-7.pdf': 1, 'pages-1-3.pdf': 3, 'pages-4-6.pdf': 3 },
        });
    });

    it('gives a single PDF for a single part', async () => {
        const { split } = await import('@/js/logic/split');
        await load(await makePdf('SP', 7));
        splitDom('range', `<input id="page-range" value="2-4">`);
        await split();
        const out = await lastOutput();
        expect(out.getPageCount()).toBe(3);
        expect(hasText(out, 0, 'SP-P2')).toBe(true);
    });

    it('cuts every N pages', async () => {
        const { split } = await import('@/js/logic/split');
        await load(await makePdf('SP', 7));
        splitDom('every', `<input id="every-n" value="2">`);
        await split();
        expect((await zipEntries()).files).toEqual({
            'page-7.pdf': 1, 'pages-1-2.pdf': 2, 'pages-3-4.pdf': 2, 'pages-5-6.pdf': 2,
        });
    });
});
