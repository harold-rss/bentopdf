// The PDF editor (EmbedPDF) is bundled with the app instead of being loaded
// from snippet.embedpdf.com, and every asset it would otherwise fetch from a
// CDN is either served from this app or switched off.
import EmbedPDF from '@embedpdf/snippet';
import pdfiumWasmUrl from '@embedpdf/snippet/dist/pdfium.wasm?url';

// The editor that is currently open, if any.
let current: any = null;

const capability = (registry: any, id: string) => registry?.getCapabilityProvider?.(id)?.provides?.() ?? null;

export function openPdfEditor(target: HTMLElement, src: string) {
    const container = EmbedPDF.init({
        type: 'container',
        target,
        src,
        // PurplePDF colours: dark teal surfaces, purple accents.
        theme: {
            preference: 'dark',
            dark: {
                background: { app: '#0F2A2E', surface: '#163B40', surfaceAlt: '#12333A', elevated: '#1A444A', input: '#12333A' },
                foreground: { primary: '#E6F4F2', secondary: '#C9DDDA', muted: '#9DB8B5' },
                border: { default: '#1F4F55', subtle: '#173E43', strong: '#2D6168' },
                accent: { primary: '#8E44AD', primaryHover: '#9B59B6', primaryActive: '#7D3C98', primaryLight: '#3E1F4C', primaryForeground: '#FFFFFF' },
                interactive: { hover: '#1F4F55', active: '#2D6168', selected: '#3E1F4C', focus: '#9B59B6', focusRing: '#B57BD0' },
            },
        },
        // The engine runs in a blob: worker, which cannot resolve relative URLs.
        wasmUrl: new URL(pdfiumWasmUrl, window.location.href).toString(),
        // Default is a set of font packages on jsDelivr.
        fontFallback: null,
        // Default is a stamp library on jsDelivr.
        stamp: { manifests: [] },
        // The comments (who did what) toggle leaves the top toolbar; comments
        // get a tab in the side panel instead (see simplifyEditor).
        disabledCategories: ['panel-comment'],
        // Applied redactions are solid black boxes.
        redaction: { drawBlackBoxes: true },
        // Links (for example a contents page) work as links: one click jumps
        // to the page or opens the web address. Without this the editor
        // selects the link as an editable box instead of following it.
        annotations: {
            tools: [{ id: 'link', categories: ['annotation', 'link'] }],
            // 'form' stays locked as in the editor's default, so form fields fill on click.
            locked: { type: 'include', categories: ['form', 'link'] },
        } as any,
        // Defaults are Google Fonts stylesheets. These families are already
        // loaded by the app's own stylesheet.
        fonts: {
            ui: { family: "'DM Sans', system-ui, sans-serif" },
            signature: {
                fonts: [
                    { name: 'Signature', family: "'Great Vibes', cursive" },
                    { name: 'Script', family: "'Dancing Script', cursive" },
                    { name: 'Handwritten', family: "'Kalam', cursive" },
                ],
            },
        },
    });
    current = container ?? null;
    if (container) {
        watchForChanges(container);
        simplifyEditor(container, target);
    }
    return container;
}

// Lets the desktop shell know when the document has unsaved changes.
async function watchForChanges(container: any) {
    try {
        const registry = await container.registry;
        if (current !== container) return;
        const changed = () => {
            if (current === container) window.dispatchEvent(new CustomEvent('pdf-editor:changed'));
        };
        capability(registry, 'history')?.onHistoryChange?.(changed);
        capability(registry, 'annotation')?.onAnnotationEvent?.((event: any) => {
            // "loaded" fires when the document's existing annotations are read.
            if (event?.type !== 'loaded') changed();
        });
        capability(registry, 'form')?.onFieldValueChange?.(changed);
        guardDownload(registry);
        window.dispatchEvent(new CustomEvent('pdf-editor:ready'));
    } catch (err) {
        console.error(err);
    }
}

// Harold's rule for this app: simple and clear. These changes make the editor
// easier to get out of and less crowded:
// - Escape or right-click leaves any tool (clicking the tool again already does).
// - Only one tool is active at a time: picking a drawing tool closes the
//   Signature and Rubber stamp panels, and opening those panels ends the
//   drawing tool.
// - Comments (who did what) are a tab in the left side panel, next to
//   Thumbnails and Outline, instead of a button in the top toolbar.
const TOOL_PANELS = ['signature-panel', 'rubber-stamp-panel'];

async function simplifyEditor(container: any, target: HTMLElement) {
    try {
        const registry = await container.registry;
        if (current !== container) return;
        const annotation = capability(registry, 'annotation');
        const ui = capability(registry, 'ui');
        const commands = capability(registry, 'commands');
        const documents = capability(registry, 'document-manager');
        const activeDoc = () => documents?.getActiveDocumentId?.() ?? null;
        const uiScope = () => {
            const id = activeDoc();
            return id && ui?.forDocument ? ui.forDocument(id) : null;
        };

        const anythingActive = () =>
            !!annotation?.getActiveTool?.() ||
            !!capability(registry, 'redaction')?.isRedactActive?.() ||
            !!capability(registry, 'capture')?.isMarqueeCaptureActive?.() ||
            TOOL_PANELS.includes(uiScope()?.getActiveSidebar?.('left', 'main') ?? '');

        const leaveAllModes = () => {
            annotation?.setActiveTool?.(null);
            capability(registry, 'redaction')?.endRedact?.();
            const captureTool = capability(registry, 'capture');
            if (captureTool?.isMarqueeCaptureActive?.()) captureTool.disableMarqueeCapture?.();
            const scope = uiScope();
            if (TOOL_PANELS.includes(scope?.getActiveSidebar?.('left', 'main') ?? '')) scope.closeSidebarSlot('left', 'main');
            capability(registry, 'interaction-manager')?.activateDefaultMode?.();
        };

        // Escape leaves the tool; it still closes menus and dialogs first.
        target.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || current !== container) return;
            if (uiScope()?.isModalOpen?.() || (uiScope()?.getOpenMenus?.() ?? []).length) return;
            if (anythingActive()) leaveAllModes();
        });
        // Right-click leaves the tool instead of opening the browser menu.
        target.addEventListener('contextmenu', (event) => {
            if (current !== container || !anythingActive()) return;
            event.preventDefault();
            leaveAllModes();
        });

        // One tool at a time.
        annotation?.onActiveToolChange?.((event: any) => {
            const tool = event?.tool ?? event;
            if (!tool) return;
            const scope = uiScope();
            if (TOOL_PANELS.includes(scope?.getActiveSidebar?.('left', 'main') ?? '')) scope.closeSidebarSlot('left', 'main');
        });
        commands?.onCommandExecuted?.((event: any) => {
            if (event?.commandId === 'insert:add-signature' || event?.commandId === 'insert:add-rubber-stamp') {
                if (annotation?.getActiveTool?.()) annotation.setActiveTool(null);
            }
        });

        // Redact is one step: whatever you mark is blacked out and its text
        // removed straight away. No pending marks, no colour or comment options.
        const redaction = capability(registry, 'redaction');
        let applying = false;
        redaction?.onPendingChange?.(async (event: any) => {
            const pending = event?.pending ?? {};
            const count = Object.values(pending).reduce((n: number, items: any) => n + (items?.length ?? 0), 0);
            if (count === 0 || applying) return;
            applying = true;
            try {
                const scope = redaction.forDocument?.(event.documentId) ?? redaction;
                await scope.commitAllPending().toPromise();
            } catch (err) {
                console.error(err);
                window.alert('The redaction could not be applied. Nothing was removed.');
            } finally {
                applying = false;
            }
        });
        // The redact toolbar keeps only the Redact button.
        const redactToolbar = ui?.getSchema?.()?.toolbars?.['redaction-toolbar'];
        if (redactToolbar) {
            ui.mergeSchema({
                toolbars: {
                    'redaction-toolbar': {
                        ...redactToolbar,
                        items: [
                            { type: 'spacer', id: 'spacer-7', flex: true },
                            { type: 'command-button', id: 'redact', commandId: 'redaction:redact', variant: 'icon', categories: ['redaction', 'redaction-combined'] },
                            { type: 'spacer', id: 'spacer-8', flex: true },
                        ],
                    },
                },
            });
        }
        // Never show the "Redact Defaults" colour panel.
        redaction?.onStateChange?.((event: any) => {
            const isRedacting = event?.state?.isRedacting ?? event?.isRedacting;
            const scope = uiScope();
            if (isRedacting && scope?.getActiveSidebar?.('left', 'main') === 'annotation-panel') scope.closeSidebarSlot('left', 'main');
        });

        // Comments as a side panel tab.
        const schema = ui?.getSchema?.();
        const sidePanel = schema?.sidebars?.['sidebar-panel'];
        const tabs = sidePanel?.content?.tabs;
        if (Array.isArray(tabs) && !tabs.some((t: any) => t.id === 'comments')) {
            ui.mergeSchema({
                sidebars: {
                    'sidebar-panel': {
                        ...sidePanel,
                        content: {
                            ...sidePanel.content,
                            tabs: [...tabs, { id: 'comments', labelKey: 'panel.comment', label: 'Comments', icon: 'comment', componentId: 'comment-sidebar' }],
                        },
                    },
                },
            });
        }
    } catch (err) {
        console.error(err);
    }
}

// The editor's own Download button saves the file as it is. Redactions that
// were marked but not applied would leave the app with the text still in
// it, so apply them first, exactly as the app's own Save does.
function guardDownload(registry: any) {
    const commands = capability(registry, 'commands');
    if (!commands?.registerCommand) return;
    commands.registerCommand({
        id: 'document:export',
        labelKey: 'document.export',
        icon: 'download',
        categories: ['document', 'document-export'],
        action: async ({ registry: reg, documentId }: any) => {
            try {
                const redaction = capability(reg, 'redaction')?.forDocument?.(documentId);
                if (redaction?.getState?.()?.pendingCount > 0) {
                    const applied = await redaction.commitAllPending().toPromise();
                    if (applied === false) throw new Error('Could not apply the marked redactions.');
                }
                capability(reg, 'export')?.forDocument(documentId).download();
            } catch (err) {
                console.error(err);
                window.alert('The marked redactions could not be applied, so the file was not downloaded.');
            }
        },
    });
}

export function closePdfEditor() {
    current = null;
}

/** The open document, including any edits, as PDF bytes. */
export async function getEditorPdfBytes(): Promise<ArrayBuffer | null> {
    if (!current) return null;
    const registry = await current.registry;
    // Redactions marked but not yet applied are only boxes drawn over the
    // text; the text itself is still in the file. Apply them before saving,
    // so a marked redaction never leaves the app unapplied.
    const redaction = capability(registry, 'redaction');
    if (redaction?.getState?.()?.pendingCount > 0) {
        const applied = await redaction.commitAllPending().toPromise();
        if (applied === false) throw new Error('Could not apply the marked redactions.');
    }
    const annotations = capability(registry, 'annotation');
    // Write pending annotation changes into the document first.
    if (annotations?.commit) await annotations.commit().toPromise();
    const exporter = capability(registry, 'export');
    if (!exporter) return null;
    return exporter.saveAsCopy().toPromise();
}
