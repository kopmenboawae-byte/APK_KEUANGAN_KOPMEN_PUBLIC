# Vendored browser dependencies

These files are committed locally so the application does not require a CDN at runtime.

- SheetJS Community Edition 0.20.3 — xlsx.full.min.js — https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js
- html2pdf.js 0.10.3 — html2pdf.bundle.min.js — https://www.npmjs.com/package/html2pdf.js
- Chart.js 4.5.1 — chart.min.js (UMD build) — https://www.npmjs.com/package/chart.js

Update versions deliberately, review upstream licenses and release notes, regenerate SHA256SUMS, and run the browser/export tests before merging.

The reproducible download and license refresh procedure is maintained in `.github/workflows/vendor-offline-dependencies.yml`. Runtime HTML references only these committed local files; it does not fetch these libraries from a CDN.
