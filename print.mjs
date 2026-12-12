// Paper copies: a marked copy with a short key, or the words alone.
import { CUES } from './model.mjs';
import { $, el } from './dom.mjs';
import { LEGEND, lineIndices, renderLines } from './render.mjs';

export function mountPrint(getPiece) {
  const titleOf = piece => piece.title || 'Untitled piece';
  function fill(marked) {
    const piece = getPiece();
    const paper = $('paper-copy');
    paper.replaceChildren(el('h1', '', titleOf(piece)));
    if (marked && piece.deliveries) paper.append(el('p', 'print-key', 'Delivery: ' + piece.deliveries[piece.delivery].name));
    if (marked && piece.marks.length) {
      const used = new Set(piece.marks.map(mark => mark.kind));
      paper.append(el('p', 'print-key', LEGEND.filter(([kind]) => used.has(kind))
        .map(([kind, label]) => kind === 'stress' ? 'underlined: stress' : CUES[kind].glyph + '  ' + label.toLowerCase())
        .join(';   ')));
    }
    const words = el('div');
    renderLines(words, piece, lineIndices(piece), marked ? 'marked' : 'clean');
    paper.append(words);
  }
  function printPiece(marked) {
    $('print-dialog').close();
    fill(marked);
    window.print();
  }
  $('print').onclick = () => $('print-dialog').showModal();
  $('cancel-print').onclick = () => $('print-dialog').close();
  $('print-clean').onclick = () => printPiece(false);
  $('print-marked').onclick = () => printPiece(true);
  // Printing from the browser's own menu still gets the words.
  window.addEventListener('beforeprint', () => { if (!$('paper-copy').children.length) fill(false); });
  window.addEventListener('afterprint', () => $('paper-copy').replaceChildren());
}
