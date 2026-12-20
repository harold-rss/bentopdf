
import { showLoader, hideLoader, showAlert } from '../ui.js';
import { downloadFile, parsePageGroups, invalidPagesMessage } from '../utils/helpers.js';
import { state } from '../state.js';
import JSZip from 'jszip';

import { PDFDocument as PDFLibDocument } from 'pdf-lib';

// Track if visual selector has been rendered to avoid duplicates
let visualSelectorRendered = false;


async function renderVisualSelector() {
    if (visualSelectorRendered) return;

    const container = document.getElementById('page-selector-grid');
    if (!container) return;

    visualSelectorRendered = true;

    container.textContent = '';
        
    showLoader('Rendering page previews...');
    try {
        const pdfData = await state.pdfDoc.save();
        // @ts-expect-error TS(2304) FIXME: Cannot find name 'pdfjsLib'.
        const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 0.4 });
            const canvas = document.createElement('canvas');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
            
            const wrapper = document.createElement('div');
            wrapper.className = 'page-thumbnail-wrapper p-1 border-2 border-transparent rounded-lg cursor-pointer hover:border-indigo-500';
            // @ts-expect-error TS(2322) FIXME: Type 'number' is not assignable to type 'string'.
            wrapper.dataset.pageIndex = i - 1;

            const img = document.createElement('img');
            img.src = canvas.toDataURL();
            img.className = 'rounded-md w-full h-auto';
            const p = document.createElement('p');
            p.className = 'text-center text-xs mt-1 text-gray-300';
            p.textContent = `Page ${i}`; 
            wrapper.append(img, p);
                        
            const handleSelection = (e: any) => {
                e.preventDefault();
                e.stopPropagation();
                
                const isSelected = wrapper.classList.contains('selected');
                
                if (isSelected) {
                    wrapper.classList.remove('selected', 'border-indigo-500');
                    wrapper.classList.add('border-transparent');
                } else {
                    wrapper.classList.add('selected', 'border-indigo-500');
                    wrapper.classList.remove('border-transparent');
                }
            };

            wrapper.addEventListener('click', handleSelection);
            wrapper.addEventListener('touchend', handleSelection);
            
            wrapper.addEventListener('touchstart', (e) => {
                e.preventDefault();
            });
            container.appendChild(wrapper);
        }
    } catch (error) {
        console.error('Error rendering visual selector:', error);
        showAlert('Error', 'Failed to render page previews.');
        // 4. ADDED: Reset the flag on error so the user can try again.
        visualSelectorRendered = false;
    } finally {
        hideLoader();
    }
}


export function setupSplitTool() {
    const splitModeSelect = document.getElementById('split-mode') as HTMLSelectElement | null;
    if (!splitModeSelect) return;
    const panels: Record<string, HTMLElement | null> = {
        range: document.getElementById('range-panel'),
        every: document.getElementById('every-panel'),
        all: document.getElementById('all-pages-panel'),
        'even-odd': document.getElementById('even-odd-panel'),
        visual: document.getElementById('visual-select-panel'),
    };
    splitModeSelect.onchange = () => {
        const mode = splitModeSelect.value;
        if (mode !== 'visual') {
            visualSelectorRendered = false;
            const container = document.getElementById('page-selector-grid');
            if (container) container.innerHTML = '';
        }
        for (const [key, panel] of Object.entries(panels)) panel?.classList.toggle('hidden', key !== mode);
        if (mode === 'visual') renderVisualSelector();
    };
}

// Each group of page indices becomes one PDF. One group downloads as a PDF,
// several as a ZIP, named by their pages.
async function downloadGroups(groups: number[][], singleName: string) {
    const build = async (indices: number[]) => {
        const doc = await PDFLibDocument.create();
        const pages = await doc.copyPages(state.pdfDoc, indices);
        pages.forEach((page: any) => doc.addPage(page));
        return doc.save();
    };
    const label = (g: number[]) => (g.length === 1 ? `page-${g[0] + 1}` : `pages-${g[0] + 1}-${g[g.length - 1] + 1}`);

    if (groups.length === 1) {
        downloadFile(new Blob([new Uint8Array(await build(groups[0]))], { type: 'application/pdf' }), singleName);
        return;
    }
    showLoader('Creating ZIP file...');
    const zip = new JSZip();
    const used = new Set<string>();
    for (const group of groups) {
        let name = label(group);
        for (let n = 2; used.has(name); n++) name = `${label(group)} (${n})`;
        used.add(name);
        zip.file(`${name}.pdf`, await build(group));
    }
    downloadFile(await zip.generateAsync({ type: 'blob' }), 'split-pdf.zip');
}

export async function split() {
    const splitMode = (document.getElementById('split-mode') as HTMLSelectElement).value;
    const totalPages = state.pdfDoc.getPageCount();

    showLoader('Splitting PDF...');
    try {
        let groups: number[][] = [];
        let singleName = 'split.pdf';

        if (splitMode === 'range') {
            const input = (document.getElementById('page-range') as HTMLInputElement).value;
            if (!input.trim()) throw new Error('Please type the parts, for example 1-3, 4-6.');
            const parsed = parsePageGroups(input, totalPages);
            if (parsed.invalid.length) {
                showAlert('Invalid Pages', invalidPagesMessage(parsed.invalid, totalPages));
                return;
            }
            groups = parsed.groups;
        } else if (splitMode === 'every') {
            const n = Math.floor(Number((document.getElementById('every-n') as HTMLInputElement).value));
            if (!Number.isFinite(n) || n < 1) throw new Error('Please enter how many pages each file should have (1 or more).');
            for (let i = 0; i < totalPages; i += n) {
                groups.push(Array.from({ length: Math.min(n, totalPages - i) }, (_, k) => i + k));
            }
        } else if (splitMode === 'all') {
            groups = Array.from({ length: totalPages }, (_, i) => [i]);
        } else if (splitMode === 'even-odd') {
            const choice = (document.querySelector('input[name="even-odd-choice"]:checked') as HTMLInputElement | null)?.value;
            if (!choice) throw new Error('Please choose odd or even pages.');
            const pages = Array.from({ length: totalPages }, (_, i) => i).filter(i => (choice === 'even') === ((i + 1) % 2 === 0));
            if (pages.length === 0) throw new Error(`This PDF has no ${choice} pages.`);
            groups = [pages];
            singleName = `${choice}-pages.pdf`;
        } else if (splitMode === 'visual') {
            const pages = Array.from(document.querySelectorAll('.page-thumbnail-wrapper.selected'))
                .map(el => Number((el as HTMLElement).dataset.pageIndex))
                .sort((x, y) => x - y);
            if (pages.length === 0) throw new Error('Please click at least one page.');
            groups = [pages];
            singleName = 'selected-pages.pdf';
        }

        await downloadGroups(groups, singleName);
        if (splitMode === 'visual') visualSelectorRendered = false;
    } catch (e) {
        console.error(e);
        showAlert('Error', e.message || 'Failed to split PDF. Please check your selection.');
    } finally {
        hideLoader();
    }
}
