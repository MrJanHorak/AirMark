// Share links carry a piece in the part of the URL after #, which browsers never send to a
// server: the piece goes straight from one device to another inside the link itself.
import { parseBackup } from './model.mjs';

export const SHARE_PREFIX = 'piece=';
const MAX_DECODED = 400_000;

const toBase64Url = bytes => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = text => {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Not a share code');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
};
async function pipe(bytes, transform, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { reader.cancel(); throw new Error('Share code is too large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
export async function encodePiece(piece) {
  const json = new TextEncoder().encode(JSON.stringify(parseBackup(piece)));
  return '1.' + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}
export async function decodePiece(code) {
  const [version, body] = String(code).split(/\.(.*)/s);
  if (version !== '1' || !body) throw new Error('Unknown share code');
  const json = await pipe(fromBase64Url(body), new DecompressionStream('deflate-raw'), MAX_DECODED);
  return parseBackup(JSON.parse(new TextDecoder().decode(json)));
}
export function shareCodeFrom(hash) {
  const value = String(hash ?? '').replace(/^#/, '');
  return value.startsWith(SHARE_PREFIX) ? decodeURIComponent(value.slice(SHARE_PREFIX.length)) : null;
}
