// Markdown to PDF: headings, lists, quotes, code and bold or italic words
// become a PDF with real text (see utils/simple-doc.ts).
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile } from '../utils/helpers.js';
import { blocksToPdf, markdownToBlocks } from '../utils/simple-doc.js';
import { PageSizes } from 'pdf-lib';

const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value ?? '';

export async function mdToPdf() {
    const markdown = value('md-input').trim();
    if (!markdown) {
        showAlert('Nothing to convert', 'Type or paste some Markdown first.');
        return;
    }
    showLoader('Creating PDF...');
    try {
        const base = value('page-format') === 'letter' ? PageSizes.Letter : PageSizes.A4;
        const size: [number, number] = value('orientation') === 'landscape' ? [base[1], base[0]] : [base[0], base[1]];
        const margin = { narrow: 36, normal: 56, wide: 85 }[value('margin-size')] ?? 56;
        const bytes = await blocksToPdf(markdownToBlocks(markdown), { size, margin });
        downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), 'markdown-document.pdf');
    } catch (error) {
        console.error('Markdown to PDF error:', error);
        showAlert('Error', 'The PDF could not be created.');
    } finally {
        hideLoader();
    }
}
