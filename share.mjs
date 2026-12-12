// Share links carry a piece in the part of the URL after #, which browsers never send to a
// server: the piece goes straight from one device to another inside the link itself.
import { MAX_LIMIT, MIN_LIMIT, parseBackup } from './model.mjs';

export const SHARE_PREFIX = 'piece=', SET_PREFIX = 'set=';
const MAX_SHARED_PIECES = 30;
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
// Practice history is personal: it stays out of anything shared.
const forSharing = piece => { const { runs: _runs, ...rest } = parseBackup(piece); return rest; };
async function pack(value) {
  const json = new TextEncoder().encode(JSON.stringify(value));
  return '1.' + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}
async function unpack(code) {
  const [version, body] = String(code).split(/\.(.*)/s);
  if (version !== '1' || !body) throw new Error('Unknown share code');
  const json = await pipe(fromBase64Url(body), new DecompressionStream('deflate-raw'), MAX_DECODED);
  return JSON.parse(new TextDecoder().decode(json));
}
export const encodePiece = piece => pack(forSharing(piece));
export async function decodePiece(code) { return forSharing(await unpack(code)); }
export function encodeSet(name, pieces, limit) {
  return pack({ kind: 'airmark-set', version: 1, name, ...(limit ? { limit } : {}), pieces: pieces.map(forSharing) });
}
export async function decodeSet(code) {
  const value = await unpack(code);
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  if (value?.kind !== 'airmark-set' || value.version !== 1 || !name || name.length > 60 ||
      !Array.isArray(value.pieces) || !value.pieces.length || value.pieces.length > MAX_SHARED_PIECES ||
      (value.limit !== undefined && (!Number.isInteger(value.limit) || value.limit < MIN_LIMIT || value.limit > MAX_LIMIT)))
    throw new Error('Not a shared set');
  return { name, ...(value.limit ? { limit: value.limit } : {}), pieces: value.pieces.map(forSharing) };
}
// What the address carries after #: a piece, a set, or nothing to receive.
export function shareCodeFrom(hash) {
  const value = String(hash ?? '').replace(/^#/, '');
  for (const [type, prefix] of [['piece', SHARE_PREFIX], ['set', SET_PREFIX]])
    if (value.startsWith(prefix)) return { type, code: decodeURIComponent(value.slice(prefix.length)) };
  return null;
}
