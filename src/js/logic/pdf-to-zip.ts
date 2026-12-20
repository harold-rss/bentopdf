import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer } from '../utils/helpers.js';
import { state } from '../state.js';
import JSZip from 'jszip';


export async function pdfToZip() {
    if (state.files.length === 0) {
        showAlert('No Files', 'Please select one or more PDF files.');
        return;
    }
    showLoader('Creating ZIP file...');
    try {
        const zip = new JSZip();
        const used = new Set<string>();
        for (const file of state.files) {
            const fileBuffer = await readFileAsArrayBuffer(file);
            // Two files with the same name would overwrite each other in the zip.
            let name = file.name;
            const dot = name.lastIndexOf('.');
            const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
            for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem} (${n})${ext}`;
            used.add(name.toLowerCase());
            zip.file(name, fileBuffer as ArrayBuffer);
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        downloadFile(zipBlob, 'pdfs.zip');
    } catch (e) {
        console.error(e);
        showAlert('Error', 'Failed to create ZIP file.');
    } finally {
        hideLoader();
    }
}