import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import { encryptPdf } from '../utils/pdf-security.js';

export async function encrypt() {
    const file = state.files[0];
    const password = (document.getElementById('password-input') as HTMLInputElement).value;
    if (!password.trim()) {
        showAlert('Input Required', 'Please enter a password.');
        return;
    }

    showLoader('Encrypting...');
    try {
        const pdfData = await readFileAsArrayBuffer(file) as ArrayBuffer;
        // AES-256, keeping the pages as they are (text, links, forms).
        const bytes = await encryptPdf(pdfData, { userPassword: password, ownerPassword: password });
        downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), `encrypted-${file.name}`);
        showAlert('Success', 'Encryption complete! Your download has started.');
    } catch (error) {
        console.error('Error during PDF encryption:', error);
        showAlert('Error', 'An error occurred. The PDF might be corrupted.');
    } finally {
        hideLoader();
    }
}
