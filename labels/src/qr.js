/* Delardi Labels — qr.js
   The QR code printed on a tag. It holds the piece's tag code (ops_pieces.tag_code, 12 digits) and nothing else, so only one
   shape is ever drawn and only that one is written here: version 1 (21 x 21 squares), numeric mode, error correction H.
   tagCodeOk(code) → true for a tag code and for nothing else.
   qrMatrix(code)  → 21 strings of 21 characters, 1 for a dark square, row by row from the top; throws Error("not a tag code")
                     for anything tagCodeOk refuses, so a code that fails its check digit is never drawn.
   Nothing of the page is used (no document), and no library: qa/qr.test.cjs runs this file as it stands and compares the
   squares with those of the Python library segno for 200 codes (qa/fixtures/). */

// A tag code: 12 digits, the first a 2, the last the GS1 check digit of the eleven before it (from the left, the digits in
// places 1, 3, ... 11 count three times and the others once; the check digit brings the sum up to the next ten). The same
// rule as lbl_tag_code_ok in the database. Text only: a number, null or a list is not one.
function tagCodeOk(code) {
  if (typeof code !== "string" || !/^2[0-9]{11}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += Number(code[i]) * (i % 2 === 0 ? 3 : 1);
  return Number(code[11]) === (10 - sum % 10) % 10;
}

const qrMatrix = (() => {
  const N = 21;   // squares along a side
  const binary = (n, width) => n.toString(2).padStart(width, "0");

  // The nine data bytes: mode 0001 (numeric), the count 12 in 10 bits, the digits three at a time in 10 bits each (54 bits),
  // the terminator 0000, zeros up to the end of the eighth byte, and the pad byte 0xEC as the ninth.
  function dataBytes(code) {
    let bits = "0001" + binary(12, 10);
    for (let i = 0; i < 12; i += 3) bits += binary(Number(code.slice(i, i + 3)), 10);
    bits = (bits + "0000").padEnd(64, "0");
    const out = [];
    for (let i = 0; i < 64; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
    out.push(0xEC);
    return out;
  }

  // Reed-Solomon over GF(256), polynomial 0x11D. EXP holds the powers of 2 (twice over, so that two logarithms can be added
  // without wrapping), LOG their logarithms.
  const EXP = new Uint8Array(510), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = EXP[i + 255] = x; LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11D;
  }
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  // The generator for 17 check bytes: (x + 2^0)(x + 2^1) ... (x + 2^16), highest power first.
  const EC = 17;
  let GEN = [1];
  for (let i = 0; i < EC; i++) {
    const next = new Array(GEN.length + 1).fill(0);
    GEN.forEach((g, k) => { next[k] ^= g; next[k + 1] ^= mul(g, EXP[i]); });
    GEN = next;
  }
  // The 17 check bytes of the data: what is left when the data, followed by 17 zero bytes, is divided by the generator.
  function checkBytes(data) {
    const rem = new Array(EC).fill(0);
    for (const b of data) {
      const lead = b ^ rem.shift();
      rem.push(0);
      for (let k = 0; k < EC; k++) rem[k] ^= mul(lead, GEN[k + 1]);
    }
    return rem;
  }

  // The squares that are the same in every code of this version (FIXED says which, BLANK holds them): the three finders with
  // the light band around each, the two timing lines, and the squares of the format bits. The format squares are left light
  // here, and so is the one that is always dark (row 13, column 8); both are written last.
  const BLANK = Array.from({ length: N }, () => new Array(N).fill(0));
  const FIXED = Array.from({ length: N }, () => new Array(N).fill(false));
  for (const [top, left] of [[0, 0], [0, N - 7], [N - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = top + dr, c = left + dc;
      if (r < 0 || r >= N || c < 0 || c >= N) continue;
      const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const ring = dr === 0 || dr === 6 || dc === 0 || dc === 6, heart = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      FIXED[r][c] = true;
      BLANK[r][c] = inside && (ring || heart) ? 1 : 0;
    }
  }
  for (let i = 8; i <= N - 9; i++) {
    FIXED[6][i] = FIXED[i][6] = true;
    BLANK[6][i] = BLANK[i][6] = i % 2 === 0 ? 1 : 0;
  }
  for (let i = 0; i <= 8; i++) FIXED[8][i] = FIXED[i][8] = true;
  for (let i = 1; i <= 8; i++) FIXED[8][N - i] = FIXED[N - i][8] = true;

  // The other 208 squares in the order the bits go into them: columns two at a time from the right edge, up the first pair,
  // down the next and so on, the right square of a pair before the left; the timing column (6) belongs to no pair.
  const CELLS = [];
  for (let right = N - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let k = 0; k < N; k++) {
      const r = up ? N - 1 - k : k;
      for (const c of [right, right - 1]) if (!FIXED[r][c]) CELLS.push([r, c]);
    }
  }

  // The eight masks: a data square for which the mask is true is turned over.
  const MASKS = [
    (r, c) => (r + c) % 2 === 0,
    (r, c) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0,
    (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
  ];

  // The penalty of a masked grid by the standard's four rules; the mask with the lowest wins. Where the standard leaves the
  // reading open it is segno's, since its squares are what the check compares with: the format squares are still light when
  // a mask is judged, and rule 3 is read as written below.
  function penalty(grid) {
    const rows = grid.map((row) => row.join(""));
    const cols = rows.map((_, c) => rows.map((row) => row[c]).join(""));
    let points = 0;
    for (const line of rows.concat(cols)) {
      // rule 1: five squares of one colour in a line cost 3, each one more in that run 1
      for (let i = 1, run = 1; i <= N; i++) {
        if (i < N && line[i] === line[i - 1]) { run++; continue; }
        if (run >= 5) points += run - 2;
        run = 1;
      }
      // rule 3: what looks like a finder (dark, light, three dark, light, dark) with four light squares before it or after
      // it costs 40; beyond the edge counts as light. After one that costs, the search goes on behind it, so another that
      // shares squares with it is not counted.
      for (let at = line.indexOf("1011101"); at !== -1;) {
        const costs = !line.slice(Math.max(at - 4, 0), at).includes("1") || !line.slice(at + 7, at + 11).includes("1");
        if (costs) points += 40;
        at = line.indexOf("1011101", at + (costs ? 7 : 1));
      }
    }
    // rule 2: every 2 x 2 block of one colour costs 3
    for (let r = 1; r < N; r++) for (let c = 1; c < N; c++) {
      if (grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r - 1][c - 1]) points += 3;
    }
    // rule 4: the share of dark squares costs 10 for every full 5 % it is away from 50 %
    const dark = rows.join("").split("1").length - 1;
    return points + 10 * Math.floor(Math.abs(dark / (N * N) * 100 - 50) / 5);
  }

  // The 15 format bits for level H and each mask (the standard's table C.1: the bits 10 for H and three for the mask, ten
  // check bits after them, the whole XOR 101010000010010).
  const FORMAT_H = [0x1689, 0x13BE, 0x1CE7, 0x19D0, 0x0762, 0x0255, 0x0D0C, 0x083B];
  // They are written twice, and the square that is always dark with them: bits 0 to 7 go down column 8 from the top and,
  // again, along row 8 leftwards from the right edge; bits 14 down to 7 go along row 8 from the left and, again, up
  // column 8 from the bottom, where the dark square takes the last place. Beside the top left finder (near) both step
  // over the timing line.
  function writeFormat(grid, format) {
    for (let i = 0; i < 8; i++) {
      const low = format >> i & 1, high = format >> (14 - i) & 1, near = i < 6 ? i : i + 1;
      grid[near][8] = low;
      grid[8][N - 1 - i] = low;
      grid[8][near] = high;
      grid[N - 1 - i][8] = high;
    }
    grid[N - 8][8] = 1;
  }

  return function qrMatrix(code) {
    if (!tagCodeOk(code)) throw new Error("not a tag code");
    const data = dataBytes(code), bits = data.concat(checkBytes(data)).map((b) => binary(b, 8)).join("");
    // of two masks with the same penalty the first stays
    let best = null, least = Infinity, mask = -1;
    for (let m = 0; m < MASKS.length; m++) {
      const grid = BLANK.map((row) => row.slice());
      CELLS.forEach(([r, c], k) => { grid[r][c] = Number(bits[k]) ^ (MASKS[m](r, c) ? 1 : 0); });
      const points = penalty(grid);
      if (points < least) { best = grid; least = points; mask = m; }
    }
    writeFormat(best, FORMAT_H[mask]);
    return best.map((row) => row.join(""));
  };
})();
