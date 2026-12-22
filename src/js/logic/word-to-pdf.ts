// Word (.docx) to PDF: the text, headings, lists and tables of the document
// become a PDF with real text (see utils/simple-doc.ts). Pictures and the
// exact page layout are not kept.
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { blocksToPdf, docxToBlocks } from '../utils/simple-doc.js';
import { state } from '../state.js';

export async function wordToPdf() {
    const file = state.files[0];
    if (!file) {
        showAlert('No file', 'Choose a Word (.docx) file first.');
        return;
    }
    showLoader('Creating PDF...');
    try {
        const blocks = await docxToBlocks((await readFileAsArrayBuffer(file)) as ArrayBuffer);
        if (!blocks.length) throw new Error('This Word document has no text to convert.');
        const bytes = await blocksToPdf(blocks);
        downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), file.name.replace(/\.docx$/i, '') + '.pdf');
    } catch (error: any) {
        console.error('Word to PDF error:', error);
        const message = /not a Word|no text/.test(error?.message ?? '') ? error.message : 'This file could not be read. Only .docx files work (not older .doc files).';
        showAlert('Could not convert', message);
    } finally {
        hideLoader();
    }
}
