import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile } from '../utils/helpers.js';
import { state } from '../state.js';
import {
    PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFStream, PDFRef,
    pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject,
} from 'pdf-lib';

// Annotations that stay interactive after flattening: links are navigation,
// not editable content.
const KEEP = new Set(['/Link']);
// Annotations that never draw anything of their own.
const DROP_WITHOUT_DRAWING = new Set(['/Popup']);

const HIDDEN = 1 << 1;
const NO_VIEW = 1 << 5;

function numbers(arr: unknown): number[] | null {
    if (!(arr instanceof PDFArray)) return null;
    const out = arr.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : NaN));
    return out.some(Number.isNaN) ? null : out;
}

// The appearance stream the annotation shows when not hovered or pressed.
function normalAppearance(doc: PDFDocument, annot: PDFDict): { ref: PDFRef; stream: PDFStream } | null {
    const ap = annot.lookup(PDFName.of('AP'));
    if (!(ap instanceof PDFDict)) return null;
    let n: any = ap.get(PDFName.of('N'));
    let looked: any = doc.context.lookup(n);
    if (looked instanceof PDFDict) {
        // An appearance per state, e.g. a checkbox's /On and /Off.
        const as = annot.get(PDFName.of('AS'));
        if (!(as instanceof PDFName)) return null;
        n = looked.get(as);
        looked = doc.context.lookup(n);
    }
    if (!(looked instanceof PDFStream)) return null;
    const ref = n instanceof PDFRef ? n : doc.context.register(looked);
    return { ref, stream: looked };
}

// Draws an annotation's appearance into the page content, the way a viewer
// would show it (PDF 32000-1, 12.5.5).
function drawAppearance(doc: PDFDocument, pageIndex: number, annot: PDFDict, xobjCount: { n: number }) {
    const rect = numbers(annot.lookup(PDFName.of('Rect')));
    const appearance = normalAppearance(doc, annot);
    if (!rect || !appearance) return;

    const { ref, stream } = appearance;
    const bbox = numbers(stream.dict.lookup(PDFName.of('BBox')));
    if (!bbox) return;
    const m = numbers(stream.dict.lookup(PDFName.of('Matrix'))) ?? [1, 0, 0, 1, 0, 0];
    stream.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
    stream.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));

    // Bounding box of the BBox after the form's own matrix.
    const corners = [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]]]
        .map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
    const xs = corners.map(c => c[0]);
    const ys = corners.map(c => c[1]);
    const [bx0, bx1, by0, by1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (bx1 - bx0 === 0 || by1 - by0 === 0) return;

    const [rx0, rx1] = [Math.min(rect[0], rect[2]), Math.max(rect[0], rect[2])];
    const [ry0, ry1] = [Math.min(rect[1], rect[3]), Math.max(rect[1], rect[3])];
    const sx = (rx1 - rx0) / (bx1 - bx0);
    const sy = (ry1 - ry0) / (by1 - by0);

    const page = doc.getPage(pageIndex);
    const name = page.node.newXObject(`Flat${xobjCount.n++}`, ref);
    page.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(sx, 0, 0, sy, rx0 - bx0 * sx, ry0 - by0 * sy),
        drawObject(name),
        popGraphicsState(),
    );
}

/**
 * Turns form fields and annotations into ordinary page content, so they can
 * no longer be edited. Links keep working.
 */
export function flattenDocument(doc: PDFDocument) {
    // Form fields first, with pdf-lib's own appearance generation.
    try {
        const form = doc.getForm();
        if (form.getFields().length > 0) form.flatten();
    } catch (e) {
        // A broken form should not stop the annotations being flattened.
        console.warn('Form flatten failed; flattening widgets as annotations.', e);
    }

    const xobjCount = { n: 0 };
    doc.getPages().forEach((page, pageIndex) => {
        const annots = page.node.Annots();
        if (!annots) return;
        const keep: PDFRef[] = [];
        for (const entry of annots.asArray()) {
            const annot = doc.context.lookup(entry);
            // pdf-lib's form flatten can leave references to deleted widgets.
            if (!(annot instanceof PDFDict)) continue;
            const subtype = annot.get(PDFName.of('Subtype'))?.toString() ?? '';
            if (KEEP.has(subtype)) {
                if (entry instanceof PDFRef) keep.push(entry);
                continue;
            }
            const flagsObj = annot.lookup(PDFName.of('F'));
            const flags = flagsObj instanceof PDFNumber ? flagsObj.asNumber() : 0;
            if (!DROP_WITHOUT_DRAWING.has(subtype) && !(flags & (HIDDEN | NO_VIEW))) {
                drawAppearance(doc, pageIndex, annot, xobjCount);
            }
            if (entry instanceof PDFRef) doc.context.delete(entry);
        }
        if (keep.length) page.node.set(PDFName.of('Annots'), doc.context.obj(keep));
        else page.node.delete(PDFName.of('Annots'));
    });

    // Nothing is left for the form dictionary to describe.
    doc.catalog.delete(PDFName.of('AcroForm'));
}

export async function flatten() {
    if (!state.pdfDoc) {
        showAlert('Error', 'PDF not loaded.');
        return;
    }
    showLoader('Flattening PDF...');
    try {
        // Work on a copy, so pressing the button again starts from the original.
        const doc = await PDFDocument.load(await state.pdfDoc.save());
        flattenDocument(doc);
        const flattenedBytes = await doc.save();
        downloadFile(new Blob([new Uint8Array(flattenedBytes)], { type: 'application/pdf' }), 'flattened.pdf');
    } catch (e) {
        console.error(e);
        showAlert('Error', 'Could not flatten the PDF.');
    } finally {
        hideLoader();
    }
}
