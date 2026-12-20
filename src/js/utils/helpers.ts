import { degrees } from 'pdf-lib';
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
    const { groups, invalid } = parsePageGroups(input, totalPages);
    const indices = new Set<number>(groups.flat());
    return { indices: [...indices].sort((x, y) => x - y), invalid };
}

/**
 * Same rules as parsePageSelection, but keeps each comma-separated part on
 * its own: "1-3, 4-6" gives [[0,1,2],[3,4,5]]. Used where each part becomes
 * its own file.
 */
export function parsePageGroups(input: string, totalPages: number): { groups: number[][]; invalid: string[] } {
    const groups: number[][] = [];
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
        groups.push(Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i));
    }
    return { groups, invalid };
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


/**
 * The EXIF orientation of a JPEG (1 = upright, 3 = upside down, 6 = turn 90°
 * clockwise to view, 8 = turn 90° anticlockwise), or 1 if it has none.
 * Phone photos are usually stored sideways with one of these tags.
 */
export function jpegOrientation(data: ArrayBuffer | Uint8Array): number {
    const b = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
        const marker = b[i + 1];
        const len = (b[i + 2] << 8) | b[i + 3];
        // APP1 holding "Exif\0\0"
        if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
            const t = i + 10; // TIFF header
            const little = b[t] === 0x49;
            const u16 = (o: number) => (little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
            const u32 = (o: number) => (little
                ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
                : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
            const ifd = t + u32(t + 4);
            const count = u16(ifd);
            for (let e = 0; e < count; e++) {
                const entry = ifd + 2 + e * 12;
                if (entry + 10 > b.length) break;
                if (u16(entry) === 0x0112) {
                    const value = u16(entry + 8);
                    return value >= 1 && value <= 8 ? value : 1;
                }
            }
            return 1;
        }
        if (marker === 0xda) break; // image data starts: no EXIF before it
        i += 2 + len;
    }
    return 1;
}

/**
 * Adds a page showing the image the way it is meant to be seen, turning it
 * for EXIF orientations 3, 6 and 8 (mirrored ones are shown unmirrored).
 */
export function addUprightImagePage(pdfDoc: any, image: any, orientation = 1) {
    const { width: w, height: h } = image;
    const turn = { 3: 180, 4: 180, 5: 90, 6: 90, 7: 270, 8: 270 }[orientation] ?? 0;
    const sideways = turn === 90 || turn === 270;
    const page = pdfDoc.addPage(sideways ? [h, w] : [w, h]);
    // pdf-lib turns anticlockwise around the bottom-left corner.
    const placement: Record<number, [number, number, number]> = {
        0: [0, 0, 0],
        90: [0, w, -90],
        180: [w, h, 180],
        270: [h, 0, 90],
    };
    const [x, y, angle] = placement[turn];
    page.drawImage(image, { x, y, width: w, height: h, rotate: degrees(angle) });
    return page;
}
