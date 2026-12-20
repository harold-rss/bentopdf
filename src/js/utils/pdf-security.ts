// Real PDF encryption and decryption, keeping text, links, forms and
// bookmarks. Uses @cantoo/pdf-lib, a maintained pdf-lib fork that can read
// and write encrypted PDFs (RC4, AES-128 and AES-256).
import {
    PDFDocument as SecureDocument, PDFName, PDFDict, PDFStream, PDFInvalidObject,
} from '@cantoo/pdf-lib';

export class WrongPasswordError extends Error {
    constructor() {
        super('The password is incorrect.');
        this.name = 'WrongPasswordError';
    }
}

export type Permissions = {
    printing?: boolean;
    copying?: boolean;
    modifying?: boolean;
    annotating?: boolean;
    fillingForms?: boolean;
    contentAccessibility?: boolean;
    documentAssembly?: boolean;
};

const toBytes = (data: ArrayBuffer | Uint8Array) => (data instanceof Uint8Array ? data : new Uint8Array(data));

/** Whether the file is encrypted at all (with or without an open password). */
export async function isEncryptedPdf(data: ArrayBuffer | Uint8Array): Promise<boolean> {
    const doc = await SecureDocument.load(toBytes(data), { ignoreEncryption: true, updateMetadata: false });
    return doc.isEncrypted;
}

// After decryption the parsed file still holds the old cross-reference data,
// the old trailer (which names the Encrypt dictionary) and objects that could
// not be decrypted. Left in, they make the saved file look encrypted again.
function dropEncryptionLeftovers(doc: SecureDocument) {
    for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFInvalidObject) {
            doc.context.delete(ref);
            continue;
        }
        const dict = obj instanceof PDFStream ? obj.dict : obj instanceof PDFDict ? obj : null;
        if (!dict) continue;
        const type = dict.get(PDFName.of('Type'))?.toString();
        const isOldXref = type === '/XRef' || type === '/ObjStm';
        const isOldTrailer = dict.has(PDFName.of('Root')) && dict.has(PDFName.of('Size'));
        const isEncryptDict = dict.get(PDFName.of('Filter'))?.toString() === '/Standard' && dict.has(PDFName.of('O'));
        if (isOldXref || isOldTrailer || isEncryptDict) doc.context.delete(ref);
    }
}

/** Opens an encrypted PDF with its password ('' for owner-password-only files). */
async function open(data: ArrayBuffer | Uint8Array, password: string) {
    try {
        return await SecureDocument.load(toBytes(data), { password, updateMetadata: false });
    } catch (e: any) {
        if (/password/i.test(String(e?.message))) throw new WrongPasswordError();
        throw e;
    }
}

/** Returns the same document with its encryption removed. */
export async function decryptPdf(data: ArrayBuffer | Uint8Array, password: string): Promise<Uint8Array> {
    const doc = await open(data, password);
    dropEncryptionLeftovers(doc);
    return doc.save({ useObjectStreams: false });
}

/** Encrypts a PDF that is not encrypted yet (or was opened with `currentPassword`). */
export async function encryptPdf(
    data: ArrayBuffer | Uint8Array,
    options: { userPassword?: string; ownerPassword: string; permissions?: Permissions; currentPassword?: string },
): Promise<Uint8Array> {
    const doc = await open(data, options.currentPassword ?? '');
    dropEncryptionLeftovers(doc);
    const p = options.permissions ?? {};
    doc.encrypt({
        userPassword: options.userPassword ?? '',
        ownerPassword: options.ownerPassword,
        permissions: {
            printing: p.printing === false ? false : 'highResolution',
            copying: p.copying !== false,
            modifying: p.modifying !== false,
            annotating: p.annotating !== false,
            fillingForms: p.fillingForms !== false,
            contentAccessibility: p.contentAccessibility !== false,
            documentAssembly: p.documentAssembly !== false,
        },
    });
    return doc.save({ useObjectStreams: false });
}
