// Paper copies: a marked copy with a short key, or the words alone.
import { CUES, formatDuration } from './model.mjs';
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

// A one-page running order for a set: big titles, first lines, times and a running total.
export function printRunningOrder(name, rows, limit) {
  const paper = $('paper-copy');
  const total = rows.reduce((n, row) => n + row.seconds, 0);
  paper.replaceChildren(el('h1', '', name));
  paper.append(el('p', 'print-key', rows.length + (rows.length === 1 ? ' piece, ' : ' pieces, ') + 'about ' + formatDuration(total) +
    (limit ? ' of a ' + formatDuration(limit) + ' limit' : '') + '. Times marked * are estimates; the rest are your usual runs.'));
  const table = el('table', 'running-order');
  const head = el('tr');
  for (const label of ['', 'Piece', 'Time', 'Ends at']) head.append(el('th', '', label));
  table.append(head);
  let clock = 0;
  rows.forEach((row, i) => {
    clock += row.seconds;
    const line = el('tr');
    const title = el('td', 'ro-title');
    title.append(el('strong', '', row.title), el('span', 'ro-first', row.first));
    line.append(el('td', 'ro-n', String(i + 1)), title,
      el('td', 'ro-time', formatDuration(row.seconds) + (row.timed ? '' : '*')), el('td', 'ro-time', formatDuration(clock)));
    table.append(line);
  });
  paper.append(table);
  window.print();
}
