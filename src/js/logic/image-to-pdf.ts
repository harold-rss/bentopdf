import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer, jpegOrientation, addUprightImagePage } from '../utils/helpers.js';
import { state } from '../state.js';

import { PDFDocument as PDFLibDocument } from 'pdf-lib';

/**
 * Converts any image into a standard, web-friendly JPEG. Loses transparency.
 * @param {Uint8Array} imageBytes The raw bytes of the image file.
 * @returns {Promise<Uint8Array>} A promise that resolves with sanitized JPEG bytes.
 */
function sanitizeImageAsJpeg(imageBytes: any) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([imageBytes]);
    const imageUrl = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        async (jpegBlob) => {
          if (!jpegBlob) return reject(new Error('Canvas to JPEG conversion failed.'));
          resolve(new Uint8Array(await jpegBlob.arrayBuffer()));
        }, 'image/jpeg', 0.9
      );
      URL.revokeObjectURL(imageUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error('File could not be loaded as an image.'));
    };
    img.src = imageUrl;
  });
}

/**
 * Converts any image into a standard PNG. Preserves transparency.
 * @param {Uint8Array} imageBytes The raw bytes of the image file.
 * @returns {Promise<Uint8Array>} A promise that resolves with sanitized PNG bytes.
 */
function sanitizeImageAsPng(imageBytes: any) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([imageBytes]);
    const imageUrl = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        async (pngBlob) => {
          if (!pngBlob) return reject(new Error('Canvas to PNG conversion failed.'));
          resolve(new Uint8Array(await pngBlob.arrayBuffer()));
        }, 'image/png'
      );
      URL.revokeObjectURL(imageUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error('File could not be loaded as an image.'));
    };
    img.src = imageUrl;
  });
}


export async function imageToPdf() {
    if (state.files.length === 0) {
        showAlert('No Files', 'Please select at least one image file.');
        return;
    }
    showLoader('Converting images to PDF...');
    try {
        const pdfDoc = await PDFLibDocument.create();
        // Images to PDF lets you drag the pictures into order; Scan to PDF
        // has no such list and keeps the order the photos were taken in.
        const imageList = document.getElementById('image-list');
        const sortedFiles = imageList
            ? Array.from(imageList.children)
                  // By position, so two images with the same name both go in.
                  .map(li => state.files[Number((li as HTMLElement).dataset.fileIndex)])
                  .filter(Boolean)
            : [...state.files];

        for (const file of sortedFiles) {
            const fileBuffer = await readFileAsArrayBuffer(file);
            let image;
            let orientation = 1;

            if (file.type === 'image/jpeg') {
                try {
                    image = await pdfDoc.embedJpg(fileBuffer as Uint8Array);
                    // Re-encoded (sanitized) copies are already upright; originals may not be.
                    orientation = jpegOrientation(fileBuffer as ArrayBuffer);
                } catch (e) {
                    console.warn(`Direct JPG embedding failed for ${file.name}, sanitizing to JPG...`);
                    const sanitizedBytes = await sanitizeImageAsJpeg(fileBuffer);
                    image = await pdfDoc.embedJpg(sanitizedBytes as Uint8Array);
                }
            } else if (file.type === 'image/png') {
                try {
                    image = await pdfDoc.embedPng(fileBuffer as Uint8Array);  
                } catch (e) {
                    console.warn(`Direct PNG embedding failed for ${file.name}, sanitizing to PNG...`);
                    const sanitizedBytes = await sanitizeImageAsPng(fileBuffer);
                    image = await pdfDoc.embedPng(sanitizedBytes as Uint8Array);
                }
            } else {
                // For WebP and other types, convert to PNG to preserve transparency
                console.warn(`Unsupported type "${file.type}" for ${file.name}, converting to PNG...`);
                const sanitizedBytes = await sanitizeImageAsPng(fileBuffer);
                image = await pdfDoc.embedPng(sanitizedBytes as Uint8Array);
            }

            addUprightImagePage(pdfDoc, image, orientation);
        }

        if (pdfDoc.getPageCount() === 0) {
            throw new Error("No valid images could be processed. Please check your files.");
        }

        const pdfBytes = await pdfDoc.save();
        downloadFile(new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }), 'from-images.pdf');
    } catch (e) {
        console.error(e);
        showAlert('Error', e.message || 'Failed to create PDF from images.');
    } finally {
        hideLoader();
    }
}
