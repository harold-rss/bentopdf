const STANDARD_SIZES = {
    'A4': { width: 595.28, height: 841.89 },
    'Letter': { width: 612, height: 792 },
    'Legal': { width: 612, height: 1008 },
    'Tabloid': { width: 792, height: 1224 },
    'A3': { width: 841.89, height: 1190.55 },
    'A5': { width: 419.53, height: 595.28 },
};

export function getStandardPageName(width: any, height: any) {
    const tolerance = 1; // Allow for minor floating point variations
    for (const [name, size] of Object.entries(STANDARD_SIZES)) {
        if ((Math.abs(width - size.width) < tolerance && Math.abs(height - size.height) < tolerance) ||
            (Math.abs(width - size.height) < tolerance && Math.abs(height - size.width) < tolerance)) {
            return name;
        }
    }
    return 'Custom';
}

export function convertPoints(points: any, unit: any) {
    let result = 0;
    switch (unit) {
        case 'in':
            result = points / 72;
            break;
        case 'mm':
            result = (points / 72) * 25.4;
            break;
        case 'px':
            result = points * (96 / 72); // Assuming 96 DPI
            break;
        default: // 'pt'
            result = points;
            break;
    }
    return result.toFixed(2);
}

export const hexToRgb = (hex: any) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
        r: parseInt(result[1], 16) / 255,
        g: parseInt(result[2], 16) / 255,
        b: parseInt(result[3], 16) / 255,
    } : { r: 0, g: 0, b: 0 }; // Default to black
};

export const formatBytes = (bytes: any, decimals = 1) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

export const downloadFile = (blob: any, filename: any) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

export const readFileAsArrayBuffer = (file: any) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = (error) => reject(error);
        reader.readAsArrayBuffer(file);
    });
};

/**
 * Reads a page selection such as "1, 3-5, 8-" (1-based) into sorted, unique
 * 0-based page indices. "5-" runs to the last page, "-3" from the first,
 * "5-3" is read as "3-5", and an end past the last page stops at the last
 * page. Parts that match no page at all are returned in `invalid`, so the
 * caller can tell the user instead of silently using fewer pages.
 */
export function parsePageSelection(input: string, totalPages: number): { indices: number[]; invalid: string[] } {
    const indices = new Set<number>();
    const invalid: string[] = [];
    for (const raw of (input || '').split(',')) {
        const part = raw.trim();
        if (!part) continue;
        const range = part.match(/^(\d*)\s*-\s*(\d*)$/);
        let start: number, end: number;
        if (range && (range[1] || range[2])) {
            start = range[1] ? Number(range[1]) : 1;
            end = range[2] ? Number(range[2]) : totalPages;
            if (start > end) [start, end] = [end, start];
        } else if (/^\d+$/.test(part)) {
            start = end = Number(part);
        } else {
            invalid.push(part);
            continue;
        }
        start = Math.max(1, start);
        end = Math.min(totalPages, end);
        if (start > end) {
            invalid.push(part);
            continue;
        }
        for (let i = start; i <= end; i++) indices.add(i - 1);
    }
    return { indices: [...indices].sort((x, y) => x - y), invalid };
}

/** A message naming the parts of a page selection that match no page. */
export function invalidPagesMessage(invalid: string[], totalPages: number) {
    const parts = invalid.map(p => `"${p}"`).join(', ');
    return `${parts} ${invalid.length === 1 ? "doesn't" : "don't"} match any page. This PDF has pages 1 to ${totalPages}.`;
}

/** Like parsePageSelection, but an empty input means every page. */
export function parsePageRanges(rangeString: any, totalPages: any): number[] {
    if (!rangeString || rangeString.trim() === '') {
        return Array.from({ length: totalPages }, (_, i) => i);
    }
    return parsePageSelection(rangeString, totalPages).indices;
}

