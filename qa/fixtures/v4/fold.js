// The folding table of the model pages under qa/fixtures/v4/ (wave 6, slice 6.1), shared by kit.html and the tool
// fixtures: foldCss(cls, px, extra) gives the style that folds table .cls into one block per row when its frame
// (a size container) is px wide or narrower; ftable(cls, heads, rows, foot) writes the table. Test-only.
'use strict';
// A folding table (R15 perf.js foldCss and ftable; differences 2 to 4 of kit.html): a table while its frame is wider than px,
// one named block per row at px and under.
function foldCss(cls, px, extra) {
  return '@container (max-width:' + px + 'px){' +
    '.' + cls + ' thead{display:none}.' + cls + ',.' + cls + ' tbody,.' + cls + ' tfoot{display:block}' +
    '.tbl.' + cls + ' tbody tr,.tbl.' + cls + ' tfoot tr{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:6px 16px;height:auto;padding:12px;border-bottom:1px solid var(--mist)}' +
    '.' + cls + ' tbody tr:hover{background:none}.' + cls + ' tbody tr:nth-child(even):hover{background:var(--card)}' +
    '.tbl.' + cls + ' th[scope=row]{grid-column:1 / -1;padding:0;border:0;text-align:left;font:normal 17px/1.35 var(--serif);color:var(--navy-deep)}' +
    '.tbl.' + cls + ' td{padding:0;border:0;text-align:left;display:flex;flex-direction:column;white-space:normal}' +
    '.' + cls + ' td::before{content:attr(data-label);font:700 12px/1.3 var(--sans);letter-spacing:.1em;text-transform:uppercase;color:var(--slate)}' +
    '.tbl.' + cls + ' td:empty{display:none}' +
    '.tbl.' + cls + ' tfoot tr{background:var(--card);border-bottom:0;border-top:2px solid var(--navy)}.tbl.' + cls + ' tfoot th{font-weight:700}' +
    (extra || '') + '}';
}
function ftable(cls, heads, rows, foot) {
  const cell = (v, i) => '<td class="' + heads[i + 1][1] + '" data-label="' + heads[i + 1][0] + '">' + v + '</td>';
  return '<table class="tbl ft ' + cls + '"><thead><tr>' + heads.map(h => '<th scope="col" class="' + h[1] + '">' + h[0] + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr><th scope="row">' + r[0] + '</th>' + r.slice(1).map(cell).join('') + '</tr>').join('') + '</tbody>' +
    (foot ? '<tfoot><tr><th scope="row">' + foot[0] + '</th>' + foot.slice(1).map(cell).join('') + '</tr></tfoot>' : '') + '</table>';
}
