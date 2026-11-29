# Vendored browser dependencies

These files are committed locally so the application does not require a CDN at runtime.

- SheetJS Community Edition 0.20.3 — xlsx.full.min.js — https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js
- html2pdf.js 0.10.3 — html2pdf.bundle.min.js — https://www.npmjs.com/package/html2pdf.js
- Chart.js 4.5.1 — chart.min.js (UMD build) — https://www.npmjs.com/package/chart.js

License notices are stored in `vendor/licenses/`:
- SheetJS Community Edition: Apache-2.0 (`licenses/SheetJS-LICENSE`).
- html2pdf.js: MIT (`licenses/html2pdf.js-LICENSE`); bundled html2canvas/jsPDF notices (`licenses/html2pdf.bundle.min.js.LICENSE.txt`).
- Chart.js: MIT (`licenses/Chart.js-LICENSE.md`).

Update versions deliberately, review upstream release notes, regenerate SHA256SUMS, and run the browser/export tests before merging.
