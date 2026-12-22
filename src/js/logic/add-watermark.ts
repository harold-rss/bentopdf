import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, readFileAsArrayBuffer, hexToRgb } from '../utils/helpers.js';
import { state } from '../state.js';

import { PDFDocument as PDFLibDocument, rgb, degrees, StandardFonts } from 'pdf-lib';

// "0" is a real choice (an invisible watermark is odd, but asked for), so only
// fall back when the field is empty or not a number.
function numberOr(value: string, fallback: number) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : fallback;
}

// pdf-lib rotates around the bottom-left corner; this finds the corner that
// keeps a w x h box centred on the page at the given angle.
function centredAnchor(pageW: number, pageH: number, w: number, h: number, angleDeg: number): [number, number] {
    const a = (angleDeg * Math.PI) / 180;
    const dx = (w / 2) * Math.cos(a) - (h / 2) * Math.sin(a);
    const dy = (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a);
    return [pageW / 2 - dx, pageH / 2 - dy];
}

export function setupWatermarkUI() {
    const watermarkTypeRadios = document.querySelectorAll('input[name="watermark-type"]');
    const textOptions = document.getElementById('text-watermark-options');
    const imageOptions = document.getElementById('image-watermark-options');

    watermarkTypeRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'EventTarg... Remove this comment to see the full error message
            if (e.target.value === 'text') {
                textOptions.classList.remove('hidden');
                imageOptions.classList.add('hidden');
            } else {
                textOptions.classList.add('hidden');
                imageOptions.classList.remove('hidden');
            }
        });
    });

    const opacitySliderText = document.getElementById('opacity-text');
    const opacityValueText = document.getElementById('opacity-value-text');
    const angleSliderText = document.getElementById('angle-text');
    const angleValueText = document.getElementById('angle-value-text');
    
    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    opacitySliderText.addEventListener('input', () => opacityValueText.textContent = opacitySliderText.value);
    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    angleSliderText.addEventListener('input', () => angleValueText.textContent = angleSliderText.value);

    const opacitySliderImage = document.getElementById('opacity-image');
    const opacityValueImage = document.getElementById('opacity-value-image');
    const angleSliderImage = document.getElementById('angle-image');
    const angleValueImage = document.getElementById('angle-value-image');

    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    opacitySliderImage.addEventListener('input', () => opacityValueImage.textContent = opacitySliderImage.value);
    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    angleSliderImage.addEventListener('input', () => angleValueImage.textContent = angleSliderImage.value);
}

export async function addWatermark() {
    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'Element'.
    const watermarkType = document.querySelector('input[name="watermark-type"]:checked').value;
    
    showLoader('Adding watermark...');

    try {
        // Work on a copy, so pressing the button again starts from the original.
        const doc = await PDFLibDocument.load(await state.pdfDoc.save());
        const pages = doc.getPages();
        let watermarkAsset = null;

        if (watermarkType === 'text') {
            watermarkAsset = await doc.embedFont(StandardFonts.Helvetica);
        } else { // 'image'
            // @ts-expect-error TS(2339) FIXME: Property 'files' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
            const imageFile = document.getElementById('image-watermark-input').files[0];
            if (!imageFile) throw new Error('Please select an image file for the watermark.');
            
            const imageBytes = await readFileAsArrayBuffer(imageFile);
            if (imageFile.type === 'image/png') {
                watermarkAsset = await doc.embedPng(imageBytes as ArrayBuffer);
            } else if (imageFile.type === 'image/jpeg') {
                watermarkAsset = await doc.embedJpg(imageBytes as ArrayBuffer);
            } else {
                throw new Error('Unsupported Image. Please use a PNG or JPG for the watermark.');
            }
        }

        for (const page of pages) {
            const { width, height } = page.getSize();

            if (watermarkType === 'text') {
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const text = document.getElementById('watermark-text').value;
                if (!text.trim()) throw new Error('Please enter text for the watermark.');

                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const chosenSize = parseInt(document.getElementById('font-size').value) || 72;
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const angle = parseInt(document.getElementById('angle-text').value) || 0;
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const opacity = numberOr(document.getElementById('opacity-text').value, 0.3);
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const colorHex = document.getElementById('text-color').value;
                const textColor = hexToRgb(colorHex);
                // A long watermark shrinks to fit the page instead of running
                // off its edges.
                const rad = (angle * Math.PI) / 180;
                const cos = Math.abs(Math.cos(rad));
                const sin = Math.abs(Math.sin(rad));
                const w1 = watermarkAsset.widthOfTextAtSize(text, 1);
                const h1 = watermarkAsset.heightAtSize(1, { descender: false });
                const fit = Math.min((width * 0.9) / (w1 * cos + h1 * sin), (height * 0.9) / (w1 * sin + h1 * cos));
                const fontSize = Math.max(1, Math.min(chosenSize, fit));
                const textWidth = watermarkAsset.widthOfTextAtSize(text, fontSize);

                const textHeight = watermarkAsset.heightAtSize(fontSize, { descender: false });
                const [tx, ty] = centredAnchor(width, height, textWidth, textHeight, angle);
                page.drawText(text, {
                    x: tx,
                    y: ty,
                    font: watermarkAsset,
                    size: fontSize,
                    color: rgb(textColor.r, textColor.g, textColor.b),
                    opacity: opacity,
                    rotate: degrees(angle),
                });

            } else {
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const angle = parseInt(document.getElementById('angle-image').value) || 0;
                // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
                const opacity = numberOr(document.getElementById('opacity-image').value, 0.3);
                
                const scale = 0.5;
                const imgWidth = watermarkAsset.width * scale;
                const imgHeight = watermarkAsset.height * scale;

                const [ix, iy] = centredAnchor(width, height, imgWidth, imgHeight, angle);
                page.drawImage(watermarkAsset, {
                    x: ix,
                    y: iy,
                    width: imgWidth,
                    height: imgHeight,
                    opacity: opacity,
                    rotate: degrees(angle),
                });
            }
        }

        const newPdfBytes = await doc.save();
        downloadFile(new Blob([new Uint8Array(newPdfBytes)], { type: 'application/pdf' }), 'watermarked.pdf');

    } catch (e) {
        console.error(e);
        showAlert('Error', e.message || 'Could not add the watermark. Please check your inputs.');
    } finally {
        hideLoader();
    }
}
