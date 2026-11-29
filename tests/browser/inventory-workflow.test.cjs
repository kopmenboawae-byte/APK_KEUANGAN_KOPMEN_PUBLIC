'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'../..');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=path.resolve(root,'.'+pathname);
  if(!target.startsWith(root+path.sep)){res.writeHead(403);return res.end('Forbidden');}
  fs.readFile(target,(error,data)=>{
    if(error){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'content-type':mime[path.extname(target)]||'application/octet-stream','cache-control':'no-store'});
    res.end(data);
  });
});

(async()=>{
  await new Promise(resolve=>server.listen(4173,'127.0.0.1',resolve));
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const pageErrors=[],vendorFailures=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  page.on('requestfailed',request=>{if(request.url().includes('/vendor/'))vendorFailures.push(request.url()+' '+request.failure()?.errorText);});
  page.on('dialog',dialog=>dialog.type()==='prompt'?dialog.accept('Automated test reason'):dialog.accept());
  try{
    await page.goto('http://127.0.0.1:4173/index.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.getElementById('inventoryLedgerStatus')?.textContent.includes('Barang aktif'),null,{timeout:30000});
    const duplicateIds=await page.evaluate(()=>{const ids=Array.from(document.querySelectorAll('[id]')).map(element=>element.id);return Array.from(new Set(ids.filter((id,index)=>ids.indexOf(id)!==index)));});
    assert.deepEqual(duplicateIds,[],'rendered application DOM must not contain duplicate element IDs');

    // First-run bootstrap is performed only in this isolated browser profile.
    await page.evaluate(()=>showPage('settings'));
    await page.locator('#appUserBootstrap').waitFor({state:'visible'});
    await page.locator('#appUserBootstrapName').fill('Browser Test Admin');
    await page.locator('#appUserBootstrapUsername').fill('browser-admin');
    await page.locator('#appUserBootstrapPassword').fill('Browser-Test-Admin-2026!');
    await page.locator('#appUserBootstrap button').click();
    await page.locator('#appUserSessionLabel').waitFor({state:'visible'});
    assert.match(await page.locator('#appUserSessionLabel').textContent(),/browser-admin/);

    // Create an item and a purchase draft, then post it through the UI.
    await page.evaluate(()=>showPage('transaksi'));
    await page.locator('#inventoryItemSku').fill('E2E-ITEM-001');
    await page.locator('#inventoryItemName').fill('Barang Uji Browser');
    await page.locator('#inventoryItemUnit').fill('pcs');
    await page.locator('#inventoryItemForm button[type="submit"]').click();
    await page.waitForFunction(()=>document.getElementById('inventoryLedgerStatus')?.textContent.includes('Barang aktif: 1'));
    await page.locator('#inventoryMovementItem').selectOption({label:'E2E-ITEM-001 — Barang Uji Browser'});
    const today=new Date().toISOString().slice(0,10);
    await page.locator('#inventoryMovementDate').fill(today);
    await page.locator('#inventoryMovementQty').fill('10');
    await page.locator('#inventoryMovementUnitCost').fill('1000');
    await page.locator('#inventoryMovementEvidence').fill('E2E-PURCHASE-INVOICE-001');
    await page.locator('#inventoryMovementDate').dispatchEvent('change');
    await page.waitForFunction(()=>document.getElementById('inventoryMovementPreview')?.textContent.includes('Nilai mutasi masuk'));
    await page.locator('#inventoryMovementForm button[type="submit"]').click();
    await page.locator('#journalEntriesBody button').filter({hasText:'Posting'}).first().waitFor({state:'visible'});
    await page.locator('#journalEntriesBody button').filter({hasText:'Posting'}).first().click();
    await page.waitForFunction(()=>document.getElementById('inventoryMovementBody')?.textContent.includes('posted'));
    assert.match(await page.locator('#inventoryItemSummary').textContent(),/Saldo posted 10/);
    assert.equal(await page.locator('#journalEntriesBody button').filter({hasText:'Balik'}).count(),0,'posted inventory journal must not offer generic reversal');
    assert.match(await page.locator('#journalEntriesBody').textContent(),/Koreksi melalui mutasi persediaan/);

    // A second draft is explicitly voided; the posted stock position must remain unchanged.
    await page.locator('#inventoryMovementItem').selectOption({label:'E2E-ITEM-001 — Barang Uji Browser'});
    await page.locator('#inventoryMovementDate').fill(today);
    await page.locator('#inventoryMovementQty').fill('2');
    await page.locator('#inventoryMovementUnitCost').fill('1500');
    await page.locator('#inventoryMovementEvidence').fill('E2E-VOID-DRAFT-001');
    await page.locator('#inventoryMovementForm button[type="submit"]').click();
    await page.locator('#journalEntriesBody button').filter({hasText:'Batal'}).first().waitFor({state:'visible'});
    await page.locator('#journalEntriesBody button').filter({hasText:'Batal'}).first().click();
    await page.waitForFunction(()=>document.getElementById('inventoryMovementBody')?.textContent.includes('void'));
    assert.match(await page.locator('#inventoryItemSummary').textContent(),/Saldo posted 10/);
    const movementRowsBeforeCount=await page.locator('#inventoryMovementBody tr').count();
    assert.equal(movementRowsBeforeCount,2,'posted and void movements remain auditable');

    // A physical variance must be recorded, not auto-adjusted.
    await page.locator('#inventoryCountDate').fill(today);
    await page.locator('#inventoryCountEvidence').fill('E2E-COUNT-SHEET-001');
    await page.locator('#inventoryCountStartForm button[type="submit"]').click();
    await page.locator('#inventoryCountReviewPanel').waitFor({state:'visible'});
    await page.locator('#inventoryCountLinesBody input[data-count-line]').fill('9');
    await page.locator('#inventoryCountReviewPanel button').filter({hasText:'Simpan Hasil Hitung'}).click();
    await page.locator('#inventoryCountVerificationEvidence').fill('E2E-COUNT-VERIFICATION-001');
    await page.locator('#inventoryCountReviewerPassword').fill('Browser-Test-Admin-2026!');
    await page.locator('#inventoryCountReviewPanel button').filter({hasText:'Verifikasi Opname'}).click();
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status variance'));
    assert.equal(await page.locator('#inventoryMovementBody tr').count(),movementRowsBeforeCount,'count variance must not create an automatic stock movement');

    // A new matching count can be verified against the same posted ledger.
    await page.locator('#inventoryCountEvidence').fill('E2E-COUNT-SHEET-002');
    await page.locator('#inventoryCountStartForm button[type="submit"]').click();
    await page.locator('#inventoryCountLinesBody input[data-count-line]').fill('10');
    await page.locator('#inventoryCountReviewPanel button').filter({hasText:'Simpan Hasil Hitung'}).click();
    await page.locator('#inventoryCountVerificationEvidence').fill('E2E-COUNT-VERIFICATION-002');
    await page.locator('#inventoryCountReviewerPassword').fill('Browser-Test-Admin-2026!');
    await page.locator('#inventoryCountReviewPanel button').filter({hasText:'Verifikasi Opname'}).click();
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status verified'));
    assert.match(await page.locator('#inventoryItemSummary').textContent(),/Saldo posted 10/);

    // Selecting an older count session must restore its historical status and read-only state.
    await page.locator('#inventoryCountSelect').selectOption({index:2});
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status variance'));
    assert.equal(await page.locator('#inventoryCountLinesBody input[data-count-line]').isDisabled(),true);
    assert.equal(await page.locator('#inventoryCountReviewPanel button[onclick="verifyInventoryCount()"]').isDisabled(),true);
    await page.locator('#inventoryCountSelect').selectOption({index:1});
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status verified'));
    assert.equal(await page.locator('#inventoryCountLinesBody input[data-count-line]').isDisabled(),true);
    assert.equal(await page.locator('#inventoryMovementBody tr').count(),movementRowsBeforeCount,'verified count must not invent a stock movement');

    // Session selection must restore historical status and keep verified sessions read-only.
    await page.locator('#inventoryCountSelect').selectOption({index:2});
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status variance'));
    assert.equal(await page.locator('#inventoryCountLinesBody input[data-count-line]').isDisabled(),true);
    assert.equal(await page.locator('#inventoryCountReviewPanel button[onclick="verifyInventoryCount()"]').isDisabled(),true);
    await page.locator('#inventoryCountSelect').selectOption({index:1});
    await page.waitForFunction(()=>document.getElementById('inventoryCountStatus')?.textContent.includes('Status verified'));
    assert.equal(await page.locator('#inventoryCountLinesBody input[data-count-line]').isDisabled(),true);

    // Export the rendered legacy report through real browser downloads.
    await page.evaluate(()=>showPage('laporan'));
    await page.waitForFunction(()=>document.getElementById('laporanContent')?.textContent.includes('Basis: Transaksi Legacy'));
    const excelButton=page.locator('#page-laporan .section-title button').filter({hasText:'Excel'});
    const [excelDownload]=await Promise.all([page.waitForEvent('download'),excelButton.click()]);
    assert.ok(excelDownload.suggestedFilename().endsWith('.xlsx'));
    const excelStream=await excelDownload.createReadStream(),excelChunks=[];
    for await(const chunk of excelStream)excelChunks.push(chunk);
    const excelBytes=Buffer.concat(excelChunks);
    assert.ok(excelBytes.length>500,'Excel export must produce a non-empty workbook');
    assert.equal(excelBytes.subarray(0,2).toString(),'PK','XLSX download must be a ZIP-based Office workbook');

    const pdfButton=page.locator('#page-laporan .section-title button').filter({hasText:'PDF'});
    const [pdfDownload]=await Promise.all([page.waitForEvent('download',{timeout:60000}),pdfButton.click()]);
    assert.ok(pdfDownload.suggestedFilename().endsWith('.pdf'));
    const pdfStream=await pdfDownload.createReadStream(),pdfChunks=[];
    for await(const chunk of pdfStream)pdfChunks.push(chunk);
    const pdfBytes=Buffer.concat(pdfChunks);
    assert.ok(pdfBytes.length>1000,'PDF export must produce a non-empty document');
    assert.equal(pdfBytes.subarray(0,4).toString(),'%PDF','PDF download must contain a valid PDF header');

    // Basic narrow viewport overflow guard for the inventory screen.
    await page.evaluate(()=>showPage('transaksi'));
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(250);
    const width=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
    assert.ok(width.document<=width.viewport+2&&width.body<=width.viewport+2,'inventory screen must not create page-level horizontal overflow on mobile: '+JSON.stringify(width));
    assert.deepEqual(vendorFailures,[],'all local vendor scripts must load');
    assert.deepEqual(pageErrors,[],'browser must not raise uncaught JavaScript errors');
    console.log('Browser E2E passed: inventory draft/post/void, stock card, count session selection and authenticated variance/reconciliation, actual XLSX/PDF downloads, and mobile overflow.');
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
