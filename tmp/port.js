// Port the single-file Quran reader into the app:
//  - CSS: keep verbatim, but rename `.tools` -> `.top-tools` and `main` ->
//    `main.reader-main` so they cannot collide with Tailwind utilities.
//  - HTML: wrap in the reader mount, add the account chip.
//  - JS: keep the proven logic verbatim; replace the embedded corpus with a
//    fetched asset.
const fs = require('fs');

const P = '/workspace/tmp/';
let css = fs.readFileSync(P + 'page.css', 'utf8');
let body = fs.readFileSync(P + 'body.html', 'utf8');
let logic = fs.readFileSync(P + 'reader-logic.js', 'utf8');

// ---------- CSS ----------
css = css.replace(/(^|[\s,}])\.tools(?=[\s,{:.>])/g, '$1.top-tools');
css = css.replace(/(^|[\s,}])main(?=[\s,{:.>])/g, '$1main.reader-main');
css = css.replace(/(^|\n)body\{/g, '\n#quran-reader-root{');
css = css.replace(/(^|\n)body::before\{/g, '\n#quran-reader-root::before{');
css = css.replace(/html\[data-theme="dark"\] body::before/g,
                  'html[data-theme="dark"] #quran-reader-root::before');

// ---------- HTML ----------
body = body.replace(/<div class="tools">/, '<div class="top-tools">');
body = body.replace('</header>',
  '  <div class="acct-wrap" id="acctWrap"></div>\n</header>');
body = body.replace('<main>', '<main class="reader-main">');

// ---------- JS ----------
logic = logic.replace('/*SURAHS_PLACEHOLDER*/',
  'let SURAHS = [];\nlet PASHTO_PS = {};\n');
logic = logic.replace('/*PASHTO_PLACEHOLDER*/', '');

const out =
`/* ==========================================================================
   QURAN READER - ported from the single-file page (quran-urdu v15).
   The reader logic below is kept verbatim; only the data source changed:
   SURAHS / PASHTO_PS are fetched from /quran/corpus.json instead of being
   embedded in the document.
   ========================================================================== */
${logic}`;

fs.writeFileSync(P + 'reader.js', out);
fs.mkdirSync('/workspace/app/client/public/quran', { recursive: true });
fs.writeFileSync('/workspace/app/client/src/quran-reader.css', css);
fs.writeFileSync(P + 'reader-body.html', body);
console.log('css=' + css.length + ' body=' + body.length + ' js=' + out.length);

// Copy the corpus into the app's public dir (fetched once on load).
fs.copyFileSync(P + 'corpus.json', '/workspace/app/client/public/quran/corpus.json');
console.log('corpus copied: ' + fs.statSync('/workspace/app/client/public/quran/corpus.json').size);
