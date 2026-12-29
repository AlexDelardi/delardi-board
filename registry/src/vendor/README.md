# Code from others, built into the page

| File | What it is |
|---|---|
| `jsQR.js` | jsQR 1.4.0, a reader of QR codes in plain JavaScript (the global `jsQR` in the page) |
| `jsQR.LICENSE` | its licence, Apache 2.0, as the package ships it |

- **From:** the npm package `jsqr@1.4.0`, files `dist/jsQR.js` and `LICENSE`; project https://github.com/cozmo/jsQR.
- **sha256 of `jsQR.js`:** `bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859`
- **Never edited.** Both files are byte for byte the published ones. `build.py` puts the licence line in front of the text
  when it builds the page.
- **To replace it:** `npm pack jsqr@<version>`, unpack it in an empty folder, copy the two files here, write the new version
  and sha256 above and in the licence line in `build.py` and `qa/scan.js`, then build and run `node qa/test.js scan`.
