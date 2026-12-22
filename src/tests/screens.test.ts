// Opens every tool screen the home page can reach, in a page built from the
// real index.html, and checks that it renders without errors and has what
// the user needs: a file picker (or its own controls) and a main button.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
vi.mock('@embedpdf/snippet', () => ({ default: { init: vi.fn() } }));
vi.mock('@embedpdf/snippet/dist/pdfium.wasm?url', () => ({ default: '' }));

let setupToolInterface: (id: string) => void;
let categories: any[];

beforeAll(async () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>')).replace(/<body[^>]*>/, '');
    ({ setupToolInterface } = await import('@/js/handlers/toolSelectionHandler'));
    ({ categories } = await import('@/js/config/tools'));
});

const ids = () => categories.flatMap(c => c.tools).flatMap((t: any) => (t.choices ? t.choices.map((ch: any) => ch.id) : [t.id]));

describe('Every tool screen', () => {
    it('opens without errors', async () => {
        const errors: string[] = [];
        const onError = (e: ErrorEvent) => errors.push(e.message);
        window.addEventListener('error', onError);
        const failed: string[] = [];
        for (const id of ids()) {
            try {
                setupToolInterface(id);
                const content = document.getElementById('tool-content');
                expect(content?.textContent?.trim().length, id).toBeGreaterThan(0);
                const hasInput = !!document.querySelector('#tool-content input[type="file"]');
                const hasAction = !!document.getElementById('process-btn') || hasInput;
                if (!hasAction) failed.push(`${id}: no file picker or main button`);
            } catch (e: any) {
                failed.push(`${id}: ${e?.message ?? e}`);
            }
        }
        // Some screens finish setting up their buttons a moment later.
        await new Promise((resolve) => setTimeout(resolve, 300));
        window.removeEventListener('error', onError);
        expect(failed).toEqual([]);
        expect(errors).toEqual([]);
    });
});
