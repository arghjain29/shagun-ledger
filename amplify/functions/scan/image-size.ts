/**
 * Width / height of a JPEG or PNG, read from its header. Textract measures positions as
 * fractions of each side, so the parser needs the real proportions to measure tilt.
 * Returns 1 (square) when the header can't be read: angles are then slightly off, but
 * quarter turns are still recognised.
 */
export function imageAspect(bytes: Uint8Array): number {
  const size = pngSize(bytes) ?? jpegSize(bytes);
  if (!size || size.width <= 0 || size.height <= 0) return 1;
  return size.width / size.height;
}

interface Size {
  width: number;
  height: number;
}

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1];
}

function u32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
}

function pngSize(bytes: Uint8Array): Size | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((b, i) => bytes[i] !== b)) return null;
  return { width: u32(bytes, 16), height: u32(bytes, 20) };
}

/** Start-of-frame markers carry the size; C4 (Huffman), C8 and CC (arithmetic) do not. */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegSize(bytes: Uint8Array): Size | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1; // padding byte
      continue;
    }
    if (isStartOfFrame(marker)) {
      return { height: u16(bytes, at + 5), width: u16(bytes, at + 7) };
    }
    at += 2 + u16(bytes, at + 2);
  }
  return null;
}
