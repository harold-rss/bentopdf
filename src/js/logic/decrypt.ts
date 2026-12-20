import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import { decryptPdf, WrongPasswordError } from '../utils/pdf-security.js';

export async function decrypt() {
    const file = state.files[0];
    // Empty is allowed: many protected PDFs open without a password and only
    // restrict printing or editing.
    const password = (document.getElementById('password-input') as HTMLInputElement).value;

    showLoader('Removing the password...');
    try {
        const pdfData = await readFileAsArrayBuffer(file) as ArrayBuffer;
        const bytes = await decryptPdf(pdfData, password);
        downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), `unlocked-${file.name}`);
        showAlert('Success', 'Decryption complete! Your download has started.');
    } catch (error) {
        console.error('Error during PDF decryption:', error);
        if (error instanceof WrongPasswordError) {
            showAlert(password ? 'Incorrect Password' : 'Password Required',
                password ? 'The password you entered is incorrect.' : 'This PDF needs its password to open. Please enter it.');
        } else {
            showAlert('Error', 'An error occurred. The PDF might be corrupted.');
        }
    } finally {
        hideLoader();
    }
}
