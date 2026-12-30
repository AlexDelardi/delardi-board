"""Writes qr.json beside it: the QR codes labels/src/qr.js must draw, square for square.

Run from anywhere:  python3 labels/src/qa/fixtures/make_qr.py
It needs the library segno (pip install segno), and only to run this again: the check
(labels/src/qa/qr.test.cjs) reads qr.json and never this script. qr.json is never edited by hand.
Run again, it writes the same bytes: the 200 codes are fixed (five running numbers named here and
195 more from a fixed seed), and nothing of the day or the machine goes into the file.

qr.json is a list, one line per code: the tag code and its 21 rows of 21 characters, 1 for a dark
square, row by row from the top. The codes are made from running numbers, not read from the store's data.
"""
import json
import pathlib
import random

import segno

OUT = pathlib.Path(__file__).resolve().with_name('qr.json')
LAST = 9999999999                       # the largest running number a tag code holds (ten digits)
NAMED = [1, 2, 3, 4096, LAST]
SPREAD = 195
# The seed is the first, counting up from 1, whose 195 codes include one that shows how a finder look-alike is
# counted when it shares squares with one already counted (rule 3 of the mask's penalty: segno leaves it out).
# About one code in 6000 shows it; here it is RARE. If qr.js counted that look-alike too, RARE would get another
# mask than segno gives it and the check would fail.
SEED = 38
RARE = '262840598455'


def tag_code(n):
    # as db/functions/lbl_tag_code_make.sql: a 2, the running number in ten digits and the GS1 check digit
    # (from the left, the digits in places 1, 3, ... 11 count three times and the others once; the check digit
    # brings the sum up to the next ten)
    v = '2' + str(n).zfill(10)
    s = sum(int(d) * (3 if i % 2 == 0 else 1) for i, d in enumerate(v))
    return v + str((10 - s % 10) % 10)


def numbers():
    # the named ones first, then the spread over the whole range. Only random() is used: Python keeps its
    # sequence for a seed the same from version to version
    rng = random.Random(SEED)
    out = list(NAMED)
    while len(out) < len(NAMED) + SPREAD:
        n = 1 + int(rng.random() * LAST)
        if n not in out:
            out.append(n)
    return out


def main():
    codes = [tag_code(n) for n in numbers()]
    assert len(codes) == len(NAMED) + SPREAD == 200
    assert RARE in codes, f'{RARE} is not among the codes; see SEED'
    lines, masks = [], set()
    for code in codes:
        qr = segno.make(code, error='h', mode='numeric', micro=False, boost_error=False)
        assert qr.version == 1, f'{code}: version {qr.version}, not 1'
        rows = [''.join('1' if square else '0' for square in row) for row in qr.matrix]
        assert len(rows) == 21 and all(len(r) == 21 for r in rows), f'{code}: not 21 x 21'
        masks.add(qr.mask)
        lines.append(json.dumps({'code': code, 'rows': rows}, separators=(',', ':')))
    # a fixture in which one of the eight masks never wins would leave that mask untested
    assert masks == set(range(8)), f'masks chosen: {sorted(masks)}; take another seed'
    OUT.write_bytes(('[\n' + ',\n'.join(lines) + '\n]\n').encode('ascii'))
    print(f'{OUT.name}: {len(lines)} codes')


if __name__ == '__main__':
    main()
