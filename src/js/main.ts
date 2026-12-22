import { categories, type Tool } from './config/tools.js';
import { dom, switchView, hideAlert, toolTemplates } from './ui.js';
import { setupToolInterface } from './handlers/toolSelectionHandler.js';
import { createIcons, icons } from 'lucide';
import * as pdfjsLib from 'pdfjs-dist';
import "../css/styles.css";
import "./fonts.js";
import { initDesktop } from "./desktop.js";
import { initMobile } from "./mobile.js";

// Home screen: one tab per group, the group's tools as cards. Searching shows
// matching tools from every tab. A card with choices opens a short list.
let activeTab = 0;

function toolCard(tool: Tool) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tool-card';
    card.dataset.toolId = tool.id;
    const badge = document.createElement('span');
    badge.className = 'tool-icon';
    const icon = document.createElement('i');
    icon.className = 'w-7 h-7';
    icon.setAttribute('data-lucide', tool.icon);
    badge.appendChild(icon);
    const name = document.createElement('h3');
    name.className = 'tool-name';
    name.textContent = tool.name;
    const subtitle = document.createElement('p');
    subtitle.className = 'tool-sub';
    subtitle.textContent = tool.subtitle;
    card.append(badge, name, subtitle);
    return card;
}

function renderHome() {
    const grid = dom.toolGrid;
    let tabs = document.getElementById('tool-tabs');
    if (!tabs) {
        tabs = document.createElement('div');
        tabs.id = 'tool-tabs';
        tabs.setAttribute('role', 'tablist');
        tabs.className = 'tab-bar';
        grid.parentElement.insertBefore(tabs, grid);
    }
    const search = (document.getElementById('search-bar') as HTMLInputElement | null)?.value.trim().toLowerCase() ?? '';

    tabs.textContent = '';
    categories.forEach((category, index) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.setAttribute('role', 'tab');
        const selected = !search && index === activeTab;
        tab.setAttribute('aria-selected', String(selected));
        tab.className = `tab${selected ? ' tab-active' : ''}`;
        const icon = document.createElement('i');
        icon.className = 'w-4 h-4';
        icon.setAttribute('data-lucide', category.icon);
        tab.append(icon, category.name);
        tab.onclick = () => {
            activeTab = index;
            const bar = document.getElementById('search-bar') as HTMLInputElement | null;
            if (bar) bar.value = '';
            renderHome();
        };
        tabs.appendChild(tab);
    });

    grid.textContent = '';
    const matches = (tool: Tool) => [tool.name, tool.subtitle, ...(tool.choices ?? []).flatMap(c => [c.name, c.subtitle])]
        .some(text => text.toLowerCase().includes(search));
    const shown = search
        ? categories.flatMap(c => c.tools).filter(matches)
        : categories[activeTab].tools;
    shown.forEach(tool => grid.appendChild(toolCard(tool)));
    if (shown.length === 0) {
        const none = document.createElement('p');
        none.className = 'col-span-full text-center text-gray-400 py-8';
        none.textContent = 'No tool matches that search.';
        grid.appendChild(none);
    }
    createIcons({ icons });
}

// "What do you want to do?" for a card that groups several tools.
function openChoices(tool: Tool) {
    dom.toolContent.textContent = '';
    const heading = document.createElement('h2');
    heading.className = 'text-2xl font-bold text-white mb-2';
    heading.textContent = tool.name;
    const lead = document.createElement('p');
    lead.className = 'mb-6 text-gray-400';
    lead.textContent = 'What do you want to do?';
    const list = document.createElement('div');
    list.className = 'space-y-3';
    for (const choice of tool.choices ?? []) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'choice-row';
        const name = document.createElement('span');
        name.className = 'block font-semibold text-white text-lg';
        name.textContent = choice.name;
        const sub = document.createElement('span');
        sub.className = 'block text-sm text-gray-400 mt-1';
        sub.textContent = choice.subtitle;
        const text = document.createElement('span');
        text.className = 'flex-1';
        text.append(name, sub);
        const arrow = document.createElement('i');
        arrow.className = 'w-5 h-5 text-indigo-300';
        arrow.setAttribute('data-lucide', 'chevron-right');
        button.append(text, arrow);
        button.onclick = () => setupToolInterface(choice.id);
        list.appendChild(button);
    }
    dom.toolContent.append(heading, lead, list);
    createIcons({ icons });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    switchView('tool');
}

const init = () => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
    ).toString();

    renderHome();

    document.getElementById('search-bar')?.addEventListener('input', renderHome);
    // The big button on the home screen: straight into the PDF editor.
    document.getElementById('open-pdf-btn')?.addEventListener('click', () => setupToolInterface('edit'));
    document.getElementById('app-open-pdf-btn')?.addEventListener('click', () => setupToolInterface('edit'));

    dom.toolGrid.addEventListener('click', (e) => {
        const card = (e.target as HTMLElement).closest('.tool-card') as HTMLElement | null;
        if (!card) return;
        const tool = categories.flatMap(c => c.tools).find(t => t.id === card.dataset.toolId);
        if (tool?.choices) openChoices(tool);
        else if (tool) setupToolInterface(tool.id);
    });
    // A link such as index.html#tool=ocr-pdf opens that tool screen directly
    // (also how the automated tests reach tools that sit behind a tab or choice).
    const openFromHash = () => {
        const match = location.hash.match(/^#tool=([a-z0-9-]+)$/);
        if (match && toolTemplates[match[1]]) setupToolInterface(match[1]);
    };
    window.addEventListener('hashchange', openFromHash);
    openFromHash();

    dom.backToGridBtn.addEventListener('click', () => switchView('grid'));
    dom.alertOkBtn.addEventListener('click', hideAlert);

    const faqAccordion = document.getElementById('faq-accordion');
    if (faqAccordion) {
        faqAccordion.addEventListener('click', (e) => {
            // @ts-expect-error TS(2339) FIXME: Property 'closest' does not exist on type 'EventTa... Remove this comment to see the full error message
            const questionButton = e.target.closest('.faq-question');
            if (!questionButton) return;

            const faqItem = questionButton.parentElement;
            const answer = faqItem.querySelector('.faq-answer');

            faqItem.classList.toggle('open');

            if (faqItem.classList.contains('open')) {
                answer.style.maxHeight = answer.scrollHeight + 'px';
            } else {
                answer.style.maxHeight = '0px';
            }
        });
    }

    createIcons({ icons });
    console.log('Please share our tool and share the love!');
};

document.addEventListener('DOMContentLoaded', () => {
    init();
    initDesktop();
    initMobile();
});