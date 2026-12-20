
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, hexToRgb } from '../utils/helpers.js';
import { state } from '../state.js';

import {
    PDFDocument as PDFLibDocument, pushGraphicsState, popGraphicsState, setFillingRgbColor, rectangle, fill,
} from 'pdf-lib';

export async function changeBackgroundColor() {
    if (!state.pdfDoc) {
        showAlert('Error', 'PDF not loaded.');
        return;
    }

    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    const colorHex = document.getElementById('background-color').value;
    const color = hexToRgb(colorHex);

    showLoader('Changing background color...');
    try {
        // Paint the colour underneath each page's own content, so text,
        // links, form fields and page rotation all stay as they were.
        const newPdfDoc = await PDFLibDocument.load(await state.pdfDoc.save());
        for (const page of newPdfDoc.getPages()) {
            const box = page.getMediaBox();
            const background = newPdfDoc.context.register(newPdfDoc.context.contentStream([
                pushGraphicsState(),
                setFillingRgbColor(color.r, color.g, color.b),
                rectangle(box.x, box.y, box.width, box.height),
                fill(),
                popGraphicsState(),
            ]));
            const after = newPdfDoc.context.register(newPdfDoc.context.contentStream([]));
            page.node.wrapContentStreams(background, after);
        }

        const newPdfBytes = await newPdfDoc.save();
        downloadFile(new Blob([new Uint8Array(newPdfBytes)], { type: 'application/pdf' }), 'background-changed.pdf');
    } catch (e) {
        console.error(e);
        showAlert('Error', 'Could not change the background color.');
    } finally {
        hideLoader();
    }
}