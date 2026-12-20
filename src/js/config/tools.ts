// The home screen: 5 top tabs, 19 tools. Harold's rule for PurplePDF is
// "simple and clear", so overlapping tools are grouped behind one card.
// A card with `choices` opens a short "what do you want to do?" list; each
// choice is one of the app's tool screens (its id in toolTemplates).

export type ToolChoice = { id: string; name: string; subtitle: string };
export type Tool = { id: string; name: string; icon: string; subtitle: string; choices?: ToolChoice[] };
export type Category = { name: string; icon: string; tools: Tool[] };

export const categories: Category[] = [
    {
        name: 'Edit',
        icon: 'pencil',
        tools: [
            { id: 'edit', name: 'PDF Editor', icon: 'file-pen-line', subtitle: 'View, highlight, comment, redact, sign and fill in forms.' },
            { id: 'compare-pdfs', name: 'Compare', icon: 'git-compare', subtitle: 'See two versions side by side.' },
        ],
    },
    {
        name: 'Pages',
        icon: 'files',
        tools: [
            {
                id: 'choose:organize', name: 'Organize pages', icon: 'layout-grid', subtitle: 'Move, copy, delete, rotate or add pages.',
                choices: [
                    { id: 'duplicate-organize', name: 'Move, copy or delete pages', subtitle: 'Drag pages into a new order, copy or remove them.' },
                    { id: 'rotate', name: 'Rotate pages', subtitle: 'Turn pages a quarter turn at a time.' },
                    { id: 'add-blank-page', name: 'Add a blank page', subtitle: 'Insert an empty page where you want it.' },
                    { id: 'remove-blank-pages', name: 'Remove blank pages', subtitle: 'Find and delete empty pages.' },
                    { id: 'reverse-pages', name: 'Reverse the order', subtitle: 'Last page first.' },
                ],
            },
            { id: 'cropper', name: 'Crop', icon: 'crop', subtitle: 'Trim the edges of pages.' },
            {
                id: 'choose:numbers', name: 'Numbers & headers', icon: 'list-ordered', subtitle: 'Page numbers, headers and footers.',
                choices: [
                    { id: 'add-page-numbers', name: 'Page numbers', subtitle: 'Number every page.' },
                    { id: 'add-header-footer', name: 'Header & footer', subtitle: 'Text at the top or bottom of pages.' },
                ],
            },
            { id: 'add-watermark', name: 'Watermark', icon: 'droplets', subtitle: 'Text or a picture across every page.' },
            {
                id: 'choose:page-size', name: 'Page size', icon: 'ruler', subtitle: 'Check page sizes or make them all the same.',
                choices: [
                    { id: 'fix-dimensions', name: 'Make all pages the same size', subtitle: 'For example, all A4.' },
                    { id: 'page-dimensions', name: 'See page sizes', subtitle: 'Size and orientation of each page.' },
                ],
            },
            {
                id: 'choose:smaller', name: 'Make smaller', icon: 'zap', subtitle: 'Reduce the file size.',
                choices: [
                    { id: 'compress', name: 'Compress', subtitle: 'Smaller file, same look.' },
                    { id: 'pdf-to-greyscale', name: 'Greyscale', subtitle: 'Black and white only, often much smaller.' },
                ],
            },
        ],
    },
    {
        name: 'Merge & Split',
        icon: 'combine',
        tools: [
            {
                id: 'choose:merge', name: 'Merge', icon: 'combine', subtitle: 'Join PDFs into one.',
                choices: [
                    { id: 'merge', name: 'One after the other', subtitle: 'File 1, then file 2, and so on.' },
                    { id: 'alternate-merge', name: 'Mix pages', subtitle: 'Page 1 of each file, then page 2 of each, and so on.' },
                ],
            },
            { id: 'split', name: 'Split', icon: 'scissors', subtitle: 'Cut one PDF into several files.' },
        ],
    },
    {
        name: 'Convert',
        icon: 'repeat',
        tools: [
            {
                id: 'choose:images-to-pdf', name: 'Images to PDF', icon: 'image-up', subtitle: 'Photos and pictures into one PDF.',
                choices: [
                    { id: 'image-to-pdf', name: 'JPG, PNG or WebP', subtitle: 'Most photos and pictures.' },
                    { id: 'heic-to-pdf', name: 'iPhone photos (HEIC)', subtitle: 'Photos taken on an iPhone.' },
                    { id: 'tiff-to-pdf', name: 'TIFF', subtitle: 'Scanner files.' },
                    { id: 'svg-to-pdf', name: 'SVG', subtitle: 'Drawings and logos.' },
                    { id: 'bmp-to-pdf', name: 'BMP', subtitle: 'Older Windows pictures.' },
                    { id: 'scan-to-pdf', name: 'Scan with the camera', subtitle: 'Take photos of paper pages.' },
                ],
            },
            { id: 'word-to-pdf', name: 'Word to PDF', icon: 'file-text', subtitle: 'A .docx document as a PDF.' },
            {
                id: 'choose:text-to-pdf', name: 'Text to PDF', icon: 'type', subtitle: 'A text file as a PDF.',
                choices: [
                    { id: 'txt-to-pdf', name: 'Plain text (.txt)', subtitle: 'Text as it is.' },
                    { id: 'md-to-pdf', name: 'Markdown (.md)', subtitle: 'Text with headings and lists.' },
                ],
            },
            {
                id: 'choose:pdf-to-images', name: 'PDF to images', icon: 'image', subtitle: 'Each page as a picture.',
                choices: [
                    { id: 'pdf-to-jpg', name: 'JPG', subtitle: 'Small files, good for photos.' },
                    { id: 'pdf-to-png', name: 'PNG', subtitle: 'Sharp text and lines.' },
                    { id: 'pdf-to-webp', name: 'WebP', subtitle: 'Small files for the web.' },
                    { id: 'pdf-to-tiff', name: 'TIFF', subtitle: 'For printing and archives.' },
                    { id: 'pdf-to-bmp', name: 'BMP', subtitle: 'For older programs.' },
                ],
            },
            { id: 'pdf-to-markdown', name: 'PDF to text', icon: 'align-left', subtitle: 'Copy out all the text.' },
            { id: 'ocr-pdf', name: 'Make searchable', icon: 'scan-text', subtitle: 'Turn scanned pages into text you can search and copy.' },
        ],
    },
    {
        name: 'Protect',
        icon: 'shield',
        tools: [
            {
                id: 'choose:password', name: 'Password & permissions', icon: 'lock', subtitle: 'Lock, unlock, or limit printing and copying.',
                choices: [
                    { id: 'encrypt', name: 'Add a password', subtitle: 'Nobody can open it without the password.' },
                    { id: 'decrypt', name: 'Remove a password', subtitle: 'Save a copy that opens without one.' },
                    { id: 'change-permissions', name: 'Limit printing, copying or editing', subtitle: 'Choose what others may do.' },
                ],
            },
            { id: 'flatten', name: 'Flatten', icon: 'layers', subtitle: 'Make form fields and notes part of the page.' },
            {
                id: 'choose:clean-up', name: 'Clean up', icon: 'eraser', subtitle: 'Remove comments and hidden details.',
                choices: [
                    { id: 'remove-annotations', name: 'Remove comments and highlights', subtitle: 'Choose which kinds to remove.' },
                    { id: 'remove-metadata', name: 'Remove hidden details', subtitle: 'Author, title, dates and the program used.' },
                    { id: 'view-metadata', name: 'See hidden details', subtitle: 'What the file says about itself.' },
                    { id: 'edit-metadata', name: "Change title or author", subtitle: "Edit the file's details." },
                ],
            },
        ],
    },
];

/** A card or a choice, by id. */
export function findTool(id: string): Tool | ToolChoice | undefined {
    for (const category of categories) {
        for (const tool of category.tools) {
            if (tool.id === id) return tool;
            const choice = tool.choices?.find(c => c.id === id);
            if (choice) return choice;
        }
    }
    return undefined;
}
