// Bring poems in from plain text and Word files. Nothing leaves the device: files are read
// in the browser, and Word's zip is opened with the browser's own decompression.
import { LIMIT, validText } from './model.mjs';

export const TEXT_TYPES = ['.txt', '.md', '.text'];
const MAX_XML_BYTES = 8_000_000;

export function titleFromName(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

// Line endings, a byte-order mark and blank lines at either end are tidied; nothing else.
export function cleanText(raw) {
  return String(raw).replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
}

const u16 = (view, at) => view.getUint16(at, true);
const u32 = (view, at) => view.getUint32(at, true);
async function inflate(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { reader.cancel(); throw new Error('File is too large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
// One file out of a zip, found through the central directory.
export async function readZipEntry(bytes, wanted, limit = MAX_XML_BYTES) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_557); at--) {
    if (u32(view, at) === 0x06054b50) { end = at; break; }
  }
  if (end === -1) throw new Error('Not a zip file');
  const count = u16(view, end + 10);
  let at = u32(view, end + 16);
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || u32(view, at) !== 0x02014b50) throw new Error('Damaged zip file');
    const method = u16(view, at + 10), size = u32(view, at + 20), nameLength = u16(view, at + 28);
    const skip = nameLength + u16(view, at + 30) + u16(view, at + 32);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const local = u32(view, at + 42);
    at += 46 + skip;
    if (name !== wanted) continue;
    if (u32(view, local) !== 0x04034b50) throw new Error('Damaged zip file');
    const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    const data = bytes.subarray(start, start + size);
    if (method === 0) return data;
    if (method === 8) return inflate(data, limit);
    throw new Error('Unsupported zip compression');
  }
  throw new Error('Missing ' + wanted);
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) =>
  name[0] === '#' ? String.fromCodePoint(parseInt(name.slice(name[1] === 'x' || name[1] === 'X' ? 2 : 1), name[1] === 'x' || name[1] === 'X' ? 16 : 10))
    : entities[name] ?? whole);
const isOff = attrs => /w:val="(?:0|false|none)"/.test(attrs);
// Word paragraphs become lines (an empty paragraph is a stanza break). Underlined or bold
// words come out as *typed stress*, so the usual offer can turn them into marks, unless
// the whole paragraph is bold, which is usually a heading.
export function docxText(xml) {
  const lines = [];
  let runs = null, run = null, inText = false, inProps = false;
  const pattern = /<(\/?)(w:[A-Za-z]+)([^>]*?)(\/?)>|([^<]+)/g;
  for (const [, closing, tag, attrs, selfClosing, text] of xml.matchAll(pattern)) {
    if (text !== undefined) { if (inText && run) run.text += decodeXml(text); continue; }
    if (tag === 'w:p') {
      if (!closing && !selfClosing) runs = [];
      else if (closing || selfClosing) {
        const list = runs ?? [];
        const marked = list.filter(r => r.text.trim());
        const allBold = marked.length && marked.every(r => r.bold && !r.underline);
        lines.push(list.map(r => (r.underline || r.bold) && !allBold
          ? r.text.replace(/\S+/g, word => '*' + word + '*') : r.text).join(''));
        runs = null;
      }
    } else if (tag === 'w:r' && runs) {
      if (!closing && !selfClosing) { run = { text: '', bold: false, underline: false }; runs.push(run); }
      else if (closing) run = null;
    } else if (tag === 'w:rPr') inProps = !closing && !selfClosing;
    else if (inProps && run && tag === 'w:b') run.bold = !isOff(attrs);
    else if (inProps && run && tag === 'w:u') run.underline = !isOff(attrs);
    else if (tag === 'w:t') inText = !closing && !selfClosing;
    else if (run && !closing && tag === 'w:tab') run.text += '\t';
    else if (run && !closing && (tag === 'w:br' || tag === 'w:cr')) run.text += '\n';
  }
  // Join runs of one marked word split across Word runs ("*be**fore*" -> "be*fore*" stays
  // valid only within a word; adjacent markers simply merge).
  return lines.join('\n').replace(/\*\*/g, '');
}

// A file the person picked, as a title and words, or a reason it can't be used.
export async function poemFromFile(name, bytes) {
  const lower = name.toLowerCase();
  let text;
  if (lower.endsWith('.docx')) text = docxText(new TextDecoder().decode(await readZipEntry(bytes, 'word/document.xml')));
  else if (TEXT_TYPES.some(ext => lower.endsWith(ext))) text = new TextDecoder().decode(bytes);
  else throw new Error('AirMark reads .txt, .md and .docx files.');
  text = cleanText(text);
  if (!validText(text)) throw new Error(text.trim() ? 'It’s longer than ' + LIMIT.toLocaleString() + ' characters or 300 lines.' : 'It has no words.');
  return { version: 1, title: titleFromName(name), text, marks: [] };
}
