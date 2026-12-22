// The markup of a folding table on the pages under qa/fixtures/v4/ (kit.html and the tool fixtures). The folding itself is
// the kit's (ui/fold.js: kitFold). ftable(cls, heads, rows, foot): heads = [[text, class], ...]; the first cell of a row is
// its name. cls may hold more classes ("mx tbl-matrix"). Test-only.
'use strict';
function ftable(cls, heads, rows, foot) {
  const cell = (v, i) => '<td class="' + heads[i + 1][1] + '" data-label="' + heads[i + 1][0] + '">' + v + '</td>';
  return '<table class="tbl ' + cls + '"><thead><tr>' + heads.map(h => '<th scope="col" class="' + h[1] + '">' + h[0] + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr><th scope="row">' + r[0] + '</th>' + r.slice(1).map(cell).join('') + '</tr>').join('') + '</tbody>' +
    (foot ? '<tfoot><tr><th scope="row">' + foot[0] + '</th>' + foot.slice(1).map(cell).join('') + '</tr></tfoot>' : '') + '</table>';
}
