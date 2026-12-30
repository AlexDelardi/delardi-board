/* Delardi Labels — tagwords.js
   What a tag says: the words and figures of a piece as they stand on its tag, and where a text too long for one line is cut.
   priceFull(uzs)             → "115 171 875"; "" for a piece without a price.
   priceMln(uzs)              → "115,17 млн сум"; "" for a piece without a price.
   caratText(n)               → "0,45 ct"; "" for a piece without carats.
   codeGroups(code)           → the 12 digits of a tag code in three groups of four.
   materialText(keys)         → the materials (cat_models.metal_keys) in Russian on one line; "" for no key; null when a key
                                has no word here, because a material is never guessed.
   materialLines(keys, fits)  → the same on one line or two; [] for no key; null as above.
   splitSerial(serial)        → a serial (or an article) on two lines.
   splitBrand(brand)          → a brand on two lines, or on one when it has no place to cut.
   nameWithoutBrand(name, brand) → the Catalogue's name of a piece without the brand, which has a line of its own on the tag.
   Whether a text fits on a line is the caller's to say (fits(text) → true or false): the page measures it in the tag font.
   Nothing of the page is used, so qa/tagwords.test.cjs runs this file as it stands. */

const { priceFull, priceMln, caratText, codeGroups, materialText, materialLines, splitSerial, splitBrand, nameWithoutBrand } = (() => {
  // A whole number with a space between thousands.
  const spaced = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
  const none = (v) => v === null || v === undefined || v === "";

  function priceFull(uzs) {
    return none(uzs) ? "" : spaced(Math.round(Number(uzs)));
  }

  // Millions of so'm with two decimals. The price is counted in hundredths of a million first, so 999 999 999 reads
  // "1 000,00" and never "999,100".
  function priceMln(uzs) {
    if (none(uzs)) return "";
    const hundredths = Math.round(Number(uzs) / 10000);
    return spaced(Math.floor(hundredths / 100)) + "," + String(hundredths % 100).padStart(2, "0") + " млн сум";
  }

  // Carats with two decimals, rounded as the figure is written: 1.005 reads "1,01" (the computer holds it as 1.00499…,
  // which is why the figure is moved two places as text and not multiplied). Nothing when there are none.
  function caratText(n) {
    if (none(n) || !isFinite(Number(n))) return "";
    const hundredths = Math.round(Number(Number(n) + "e2"));
    if (!(hundredths > 0)) return "";
    return Math.floor(hundredths / 100) + "," + String(hundredths % 100).padStart(2, "0") + " ct";
  }

  function codeGroups(code) {
    return [code.slice(0, 4), code.slice(4, 8), code.slice(8, 12)];
  }

  // The words for the keys of cat_models.metal_keys. The three golds of a colour are in GOLDS as well, by their colour alone:
  // several of them on one piece are said once ("белое и розовое золото").
  const WORDS = new Map([["white_gold", "белое золото"], ["yellow_gold", "жёлтое золото"], ["rose_gold", "розовое золото"],
    ["gold", "золото"], ["platinum", "платина"], ["silver", "серебро"], ["steel", "сталь"], ["titanium", "титан"],
    ["aluminium", "алюминий"], ["ceramic", "керамика"], ["carbon", "карбон"], ["rubber", "каучук"], ["leather", "кожа"]]);
  const GOLDS = new Map([["white_gold", "белое"], ["yellow_gold", "жёлтое"], ["rose_gold", "розовое"]]);
  // "a", "a и b", "a, b и c"
  const listed = (parts) => (parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " и " + parts[parts.length - 1]);

  // The golds of a colour first, said once, then the other materials in the order of the keys.
  function materialText(keys) {
    const all = keys || [];
    if (all.some((k) => !WORDS.has(k))) return null;
    const golds = all.filter((k) => GOLDS.has(k)).map((k) => GOLDS.get(k));
    const parts = (golds.length ? [listed(golds) + " золото"] : []).concat(all.filter((k) => !GOLDS.has(k)).map((k) => WORDS.get(k)));
    const text = listed(parts);
    return text.slice(0, 1).toUpperCase() + text.slice(1);
  }

  // A text on two lines, cut at the one of its `signs` that leaves the longer line shortest (of two such places the first).
  // A space goes; any other sign stays at the end of the first line. null when there is no place to cut.
  function evenCut(text, signs) {
    let best = null;
    for (let i = 0; i < text.length; i++) {
      if (!signs.includes(text[i])) continue;
      const first = text[i] === " " ? text.slice(0, i) : text.slice(0, i + 1), second = text.slice(i + 1);
      if (first && second && (!best || Math.max(first.length, second.length) < Math.max(best[0].length, best[1].length))) best = [first, second];
    }
    return best;
  }

  // The materials on one line when that fits. Otherwise on two: a piece of golds only keeps the colours together and puts
  // "золото" below, when the colours then fit ("Белое и розовое" / "золото"); if not, the second line starts at the last
  // "и" when both lines then fit ("Розовое золото" / "и сталь"), so that no line ends in a lone "и"; and failing both, the
  // text is cut at its most even space (the caller then sets it smaller).
  function materialLines(keys, fits) {
    const text = materialText(keys);
    if (!text) return text === null ? null : [];
    if (fits(text)) return [text];
    const gold = text.lastIndexOf(" золото"), and = text.lastIndexOf(" и ");
    if (keys.every((k) => GOLDS.has(k)) && fits(text.slice(0, gold))) return [text.slice(0, gold), "золото"];
    if (and > 0 && fits(text.slice(0, and)) && fits(text.slice(and + 1))) return [text.slice(0, and), text.slice(and + 1)];
    return evenCut(text, " ") || [text];
  }

  // A serial on two lines: cut at the . - / or space nearest its middle when that sign lies in the middle third, so that
  // neither line is more than twice as long as the other. Else (no sign, or only one near an end, which would leave nearly
  // the whole serial on one line) it is cut in the middle, the first line taking the odd character.
  function splitSerial(serial) {
    const atSign = evenCut(serial, ".-/ "), half = Math.ceil(serial.length / 2);
    if (atSign && Math.max(atSign[0].length, atSign[1].length) <= 2 * Math.min(atSign[0].length, atSign[1].length)) return atSign;
    return serial.length > 1 ? [serial.slice(0, half), serial.slice(half)] : [serial];
  }

  // A brand on two lines: cut at a space or after a hyphen. A brand of one word stays on one line.
  function splitBrand(brand) {
    return evenCut(brand, " -") || [brand];
  }

  // The name without the brand: wherever the brand stands in it as whole words, in any case. What the brand leaves behind
  // (two spaces, two commas, a comma at an end) is tidied.
  function nameWithoutBrand(name, brand) {
    let out = String(name || "");
    const b = String(brand || "").trim();
    if (b) {
      const asWritten = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp("(^|[^\\p{L}\\p{N}])" + asWritten + "(?![\\p{L}\\p{N}])", "giu"), "$1");
    }
    return out.replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/,(?:\s*,)+/g, ",").replace(/^[\s,]+|[\s,]+$/g, "");
  }

  return { priceFull, priceMln, caratText, codeGroups, materialText, materialLines, splitSerial, splitBrand, nameWithoutBrand };
})();
