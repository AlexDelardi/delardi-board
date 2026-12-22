// Delardi UI kit: the folding table (guideline v4, section 2, G22). No dependencies; functions only, nothing runs at load.
// Inlined only by a page that has such a table; it needs the v4 look (class="v4" on <html>, ui/kit.css).
// kitFold(cls, px, extra?)      from now on every table.tbl.<cls> on the page turns into one block per row while its .frame
//                               is px wide or narrower inside, and is a table above that. Called once per kind of table, at
//                               the tool's start; called again with the same cls it replaces the rule. Tables drawn later
//                               follow it by themselves: it is a style (a container query), nothing is measured by script.
// kitFoldCss(cls, px, extra?) → the same as text.
//   cls: the table's own class; px: its limit (guideline v4, section 2: Logins matrix 900, Latest sign-ins 520, Devices
//   1000, Inputs split 800, Managers lines 900); extra: more rules for the folded state only (which column leads, which
//   spans the block). Every selector in it starts with the same .tbl.<cls>.
// The markup: each row starts with <th scope="row"> (the name that leads the block), each <td> carries its column's heading
// in data-label; an empty <td> is left out of the block. The cell with the row's action has the class act (its heading is not
// shown): on its own line at the left, or at the right with act-r (under editable fields). Editable fields that share a
// line: put the class fields on the table; labels then take one band of two lines, and the fields fill their columns.
// Why a script and not a class in kit.css: the limit differs per table, and a container query takes no variable.
function kitFoldCss(cls, px, extra) {
  if (typeof cls !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(cls)) throw new Error('kitFold: a class name is required');
  if (typeof px !== 'number' || !(px > 0)) throw new Error('kitFold: the limit in px is required (' + cls + ')');
  const t = ':where(.v4) .tbl.' + cls, f = t + '.fields';
  return '@container kit-frame (max-width: ' + px + 'px) {\n' + [
    t + ' thead { display: none; }',
    t + ', ' + t + ' tbody, ' + t + ' tfoot { display: block; }',
    t + ' tr { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 6px 16px; height: auto; padding: 12px; border-bottom: 1px solid #D3DCE9; }',
    // a block does not light up under the pointer: its ground says which block it is
    t + ' tbody tr:hover { background: none; }',
    t + ' tbody tr:nth-child(even):hover { background: #EEF1F7; }',
    t + ' th[scope="row"] { grid-column: 1 / -1; padding: 0; border: 0; text-align: left; font: normal 17px/1.35 var(--serif); color: #001A4A; }',
    t + ' td { display: flex; flex-direction: column; padding: 0; border: 0; text-align: left; white-space: normal; }',
    t + ' td::before { content: attr(data-label); color: #5B6478; font: 700 12px/1.3 var(--sans); letter-spacing: .1em; text-transform: uppercase; }',
    t + ' td:empty { display: none; }',
    t + ' tfoot tr { background: #EEF1F7; border-bottom: 0; border-top: 2px solid #082966; }',
    t + ' tfoot th[scope="row"] { font-weight: 700; }',
    t + ' td.nr { padding: 4px 8px; }',
    t + ' td.nr .w { display: inline; font-size: 13px; }',
    t + ' td.act { grid-column: 1 / -1; flex-direction: row; justify-content: flex-start; }',
    t + ' td.act-r { justify-content: flex-end; }',
    t + ' td.act::before { display: none; }',
    f + ' tbody tr { gap: 12px 16px; align-items: start; }',
    f + ' td:not(.act)::before { display: flex; align-items: flex-end; min-height: 2.6em; padding-bottom: 4px; }',
    f + ' :is(input:not([type="checkbox"], [type="radio"]), select) { width: 100%; min-width: 0; max-width: none; }'
  ].join('\n') + '\n' + (extra ? extra + '\n' : '') + '}';
}
function kitFold(cls, px, extra) {
  const css = kitFoldCss(cls, px, extra), id = 'kit-fold-' + cls;
  let s = document.getElementById(id);
  if (!s) {
    s = document.createElement('style');
    s.id = id;
    document.head.appendChild(s);
  }
  s.textContent = css;
}
