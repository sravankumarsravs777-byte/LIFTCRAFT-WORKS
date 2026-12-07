"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractPdfReadableText = extractPdfReadableText;
const zlib = __importStar(require("zlib"));
/**
 * Extracts readable text from PDF streams (both literal `(...)` strings and
 * PDFKit hex-encoded `<...>` glyph strings inside FlateDecode streams).
 */
function extractPdfReadableText(pdfBuffer) {
    const latin1 = pdfBuffer.toString('latin1');
    const out = [latin1];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRegex.exec(latin1)) !== null) {
        const rawStream = Buffer.from(match[1], 'latin1');
        let content = '';
        try {
            content = zlib.inflateSync(rawStream).toString('latin1');
        }
        catch {
            continue;
        }
        out.push(content);
        // Decode hex-encoded PDF strings like <5665726966696564> inside TJ/Tj
        const decodedRun = [];
        const hexRegex = /<([0-9a-fA-F]{2,})>/g;
        let hexMatch;
        while ((hexMatch = hexRegex.exec(content)) !== null) {
            const hex = hexMatch[1];
            if (hex.length % 2 === 0) {
                decodedRun.push(Buffer.from(hex, 'hex').toString('latin1'));
            }
        }
        if (decodedRun.length > 0) {
            out.push(decodedRun.join(' '));
            out.push(decodedRun.join(''));
        }
    }
    return out.join('\n');
}
//# sourceMappingURL=pdf-test.util.js.map