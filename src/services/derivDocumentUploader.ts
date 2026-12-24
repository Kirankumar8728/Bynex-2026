// ============================================================================
// Deriv KYC Document Upload Protocol & Checksum Utilities
// Implements the official Deriv WebSocket `document_upload` binary framing
// protocol matching @binary-com/binary-document-uploader.
// ============================================================================

export const MAX_KYC_FILE_BYTES = 8 * 1024 * 1024; // 8 MB (8,388,608 bytes)
export const KYC_CHUNK_SIZE_BYTES = 16384; // 16 KB

export type DerivDocumentFormat = 'PNG' | 'JPEG' | 'JPG' | 'PDF';

export type DerivDocumentType =
  | 'passport'
  | 'national_id'
  | 'driving_licence'
  | 'utility_bill'
  | 'bankstatement'
  | 'tax_identification'
  | 'power_of_attorney'
  | 'affidavit'
  | 'proof_of_age'
  | 'other';

export interface DerivDocumentUploadParams {
  documentType: DerivDocumentType | string;
  documentFormat?: DerivDocumentFormat;
  documentId?: string;
  expirationDate?: string;
  lifetimeValid?: boolean;
  pageType?: 'front' | 'back';
  documentIssuingCountry?: string;
}

// Standard RFC 1321 MD5 constants
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

const leftRotate = (x: number, c: number): number => ((x << c) | (x >>> (32 - c))) >>> 0;

/**
 * Computes lowercase hex MD5 digest for raw binary bytes (RFC 1321).
 */
export const computeMd5Hex = (bytes: Uint8Array): string => {
  const originalLenBytes = bytes.length;
  const bitLen = originalLenBytes * 8;
  // Pad to 56 mod 64 bytes (+1 for 0x80 byte, +8 for 64-bit length)
  const paddedLen = Math.ceil((originalLenBytes + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[originalLenBytes] = 0x80;

  // Append 64-bit little-endian bit length at the end
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(originalLenBytes / 0x20000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;

      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      F = (F + A + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + leftRotate(F, MD5_S[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const digest = new Uint8Array(16);
  const digestView = new DataView(digest.buffer);
  digestView.setUint32(0, a0, true);
  digestView.setUint32(4, b0, true);
  digestView.setUint32(8, c0, true);
  digestView.setUint32(12, d0, true);

  return Array.from(digest)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const detectDerivDocumentFormat = (file: File): DerivDocumentFormat | null => {
  const mime = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (mime === 'application/pdf' || ext === 'pdf') return 'PDF';
  if (mime === 'image/png' || ext === 'png') return 'PNG';
  if (mime === 'image/jpeg' || ext === 'jpeg') return 'JPEG';
  if (mime === 'image/jpg' || ext === 'jpg') return 'JPG';
  return null;
};

/**
 * Encodes binary file bytes into Deriv `document_upload` framed WebSocket chunks
 * (4B callType BE + 4B uploadId BE + 4B payloadLength BE + chunk bytes), followed by
 * the terminating 0-byte EOF chunk required by Deriv's upload endpoint.
 */
export const buildDerivBinaryUploadFrames = (
  bytes: Uint8Array,
  uploadId: number,
  callType: number,
  chunkSize: number = KYC_CHUNK_SIZE_BYTES
): Uint8Array[] => {
  const frames: Uint8Array[] = [];

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    frames.push(frameBinaryChunk(slice, uploadId, callType));
  }

  // Terminating 0-length chunk signals completion
  frames.push(frameBinaryChunk(new Uint8Array(0), uploadId, callType));
  return frames;
};

const frameBinaryChunk = (chunk: Uint8Array, uploadId: number, callType: number): Uint8Array => {
  const frame = new Uint8Array(12 + chunk.length);
  const view = new DataView(frame.buffer);
  view.setUint32(0, callType >>> 0, false);
  view.setUint32(4, uploadId >>> 0, false);
  view.setUint32(8, chunk.length >>> 0, false);
  frame.set(chunk, 12);
  return frame;
};
