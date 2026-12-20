import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import { decryptPdf, encryptPdf, WrongPasswordError } from '../utils/pdf-security.js';

const checked = (id: string) => (document.getElementById(id) as HTMLInputElement).checked;

export async function changePermissions() {
    const currentPassword = (document.getElementById('current-password') as HTMLInputElement).value;
    const newUserPassword = (document.getElementById('new-user-password') as HTMLInputElement).value;
    const newOwnerPassword = (document.getElementById('new-owner-password') as HTMLInputElement).value;

    const permissions = {
        printing: checked('allow-printing'),
        copying: checked('allow-copying'),
        modifying: checked('allow-modifying'),
        annotating: checked('allow-annotating'),
        fillingForms: checked('allow-filling-forms'),
        contentAccessibility: checked('allow-content-accessibility'),
        documentAssembly: checked('allow-document-assembly'),
    };
    const restricts = Object.values(permissions).some(allowed => !allowed);

    // An owner password is required to enforce any permissions.
    if (!newOwnerPassword && (newUserPassword || restricts)) {
        showAlert('Input Required', 'You must set a "New Owner Password" to enforce specific permissions or to set a user password.');
        return;
    }

    showLoader('Applying new permissions...');
    try {
        const file = state.files[0];
        const pdfData = await readFileAsArrayBuffer(file) as ArrayBuffer;
        const bytes = newOwnerPassword
            ? await encryptPdf(pdfData, {
                currentPassword,
                userPassword: newUserPassword,
                ownerPassword: newOwnerPassword,
                permissions,
            })
            // No new owner password and nothing restricted: the result is unprotected.
            : await decryptPdf(pdfData, currentPassword);
        downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), `permissions-changed-${file.name}`);
        showAlert('Success', 'Permissions changed successfully!');
    } catch (e) {
        console.error(e);
        if (e instanceof WrongPasswordError) {
            showAlert('Incorrect Password', 'The current password you entered is incorrect.');
        } else {
            showAlert('Error', `An unexpected error occurred: ${e?.message ?? e}`);
        }
    } finally {
        hideLoader();
    }
}
