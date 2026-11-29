'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
function extractFunction(name){
 const start=html.indexOf('function '+name+'(');assert.ok(start>=0,'missing '+name);
 const brace=html.indexOf('{',start);let depth=0,q=null,esc=false,line=false,block=false;
 for(let i=brace;i<html.length;i++){const c=html[i],n=html[i+1];if(line){if(c==='\n')line=false;continue;}if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q=null;continue;}if(c==='/'&&n==='/'){line=true;i++;continue;}if(c==='/'&&n==='*'){block=true;i++;continue;}if(c==="'"||c==='"'||c==='\x60'){q=c;continue;}if(c==='{')depth++;else if(c==='}'&&--depth===0)return html.slice(start,i+1);}
 throw new Error('unclosed '+name);
}

const start=html.indexOf('async function calcLedgerFinancials('),end=html.indexOf('async function renderLedgerReportReadiness(',start);
assert.ok(start>=0&&end>start,'ledger report engine missing');
const source=html.slice(start,end).trim().replace(/^async function calcLedgerFinancials\(/,'async function(');
const inventoryHelperStart=html.indexOf('function calculateInventoryPositionFromRows('),inventoryHelperEnd=html.indexOf('async function getInventoryPosition(',inventoryHelperStart);
assert.ok(inventoryHelperStart>=0&&inventoryHelperEnd>inventoryHelperStart,'inventory position helper missing');
const inventoryPositionHelper=vm.runInNewContext('('+html.slice(inventoryHelperStart,inventoryHelperEnd).trim()+')',{accountingIsValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(new Date(v+'T00:00:00Z').getTime())});
const accounts=[
 {code:'1101',name:'Kas Tunai',type:'asset',normal_balance:'debit'},
 {code:'1105',name:'Persediaan',type:'asset',normal_balance:'debit'},
 {code:'3401',name:'SHU Ditahan',type:'equity',normal_balance:'credit'},
 {code:'4101',name:'Penjualan',type:'revenue',normal_balance:'credit'},
 {code:'5101',name:'HPP',type:'expense',normal_balance:'debit'},
 {code:'6101',name:'Beban Operasional',type:'expense',normal_balance:'debit'}
];
const lines=[
 {id:'L1',journal_id:'OPEN',tanggal:'2026-01-01',account_code:'1101',debit:1000,credit:0,status:'posted'},
 {id:'L2',journal_id:'OPEN',tanggal:'2026-01-01',account_code:'3401',debit:0,credit:2000,status:'posted'},
 {id:'L11',journal_id:'OPEN',tanggal:'2026-01-01',account_code:'1105',debit:1000,credit:0,status:'posted'},
 {id:'L3',journal_id:'SALE',tanggal:'2026-01-02',account_code:'1101',debit:1000,credit:0,status:'posted'},
 {id:'L4',journal_id:'SALE',tanggal:'2026-01-02',account_code:'4101',debit:0,credit:1000,status:'posted'},
 {id:'L5',journal_id:'COGS',tanggal:'2026-01-03',account_code:'5101',debit:400,credit:0,status:'posted'},
 {id:'L6',journal_id:'COGS',tanggal:'2026-01-03',account_code:'1105',debit:0,credit:400,status:'posted'},
 {id:'L7',journal_id:'EXP',tanggal:'2026-01-04',account_code:'6101',debit:200,credit:0,status:'posted'},
 {id:'L8',journal_id:'EXP',tanggal:'2026-01-04',account_code:'1101',debit:0,credit:200,status:'posted'},
 {id:'L9',journal_id:'DRAFT',tanggal:'2026-01-05',account_code:'1101',debit:999999,credit:0,status:'draft'},
 {id:'L10',journal_id:'DRAFT',tanggal:'2026-01-05',account_code:'4101',debit:0,credit:999999,status:'draft'}
];
const entries=[
 {id:'OPEN',source_type:'opening_balance',source_id:'OB',status:'posted',tanggal:'2026-01-01',posted_by:'USER-ACCOUNTANT'},
 {id:'SALE',source_type:'legacy_transaction',source_id:'SALE-1',status:'posted',tanggal:'2026-01-02'},
 {id:'COGS',source_type:'inventory',source_id:'INV-COGS-1',status:'posted',tanggal:'2026-01-03'},
 {id:'EXP',source_type:'manual_adjustment',status:'posted',tanggal:'2026-01-04'},
 {id:'DRAFT',source_type:'legacy_transaction',source_id:'DRAFT-ONLY',status:'draft',tanggal:'2026-01-05'}
];
let legacy=[{id:'SALE-1',import_source:'FILE',tanggal:'2026-01-02'}];
let signoffs=[];
 const signoffUsers=[{id:'USER-REVIEWER',username:'accounting-reviewer',full_name:'Accounting Reviewer',role:'reviewer',active:true},{id:'USER-ACCOUNTANT',username:'accountant1',full_name:'Accountant One',role:'accountant',active:true}];
const inventoryMovements=[
 {id:'INV-OPEN-1',item_id:'ITEM-1',tanggal:'2026-01-01',movement_type:'opening_in',qty_in:5,qty_out:0,unit_cost:200,total_cost:1000,status:'posted',posted_at:'2026-01-01T01:00:00Z',journal_id:'OPEN',source_type:'opening_balance',source_id:'OB'},
 {id:'INV-COGS-1',item_id:'ITEM-1',tanggal:'2026-01-03',movement_type:'sale_out',qty_in:0,qty_out:2,unit_cost:200,total_cost:400,status:'posted',posted_at:'2026-01-03T01:00:00Z',journal_id:'COGS'}
];
const inventoryItems=[{id:'ITEM-1',sku:'SKU-1',name:'Barang Uji',unit:'pcs',active:true}];
const inventoryCounts=[{id:'COUNT-1',as_of_date:'2026-01-31',status:'verified',reviewed_by:'USER-REVIEWER',reviewer:'accounting-reviewer',reviewer_role:'reviewer',reviewed_at:'2026-02-01T08:00:00Z',evidence_reference:'INV-COUNT-FINAL',ledger_total_value:600,ledger_total_quantity:3}];
const inventoryCountLines=[{id:'COUNT-1::ITEM-1',count_id:'COUNT-1',item_id:'ITEM-1',system_quantity:3,system_value:600,movement_count:2,physical_quantity:3,variance_qty:0,status:'verified'}];
const subledgerParties=[];
const bkMasters=[];
const subledgerSnapshotHelper=vm.runInNewContext('('+extractFunction('buildSubledgerReconciliationSnapshot')+')');
const emptySubledgerSnapshot=subledgerSnapshotHelper([],subledgerParties,bkMasters,'2026-01-31');
const subledgerReconciliations=[{id:'SUBREC-1',as_of_date:'2026-01-31',status:'verified',snapshot_json:JSON.stringify(emptySubledgerSnapshot),snapshot_ready:true,reviewed_by:'USER-REVIEWER',reviewer:'accounting-reviewer',reviewer_role:'reviewer',reviewed_at:'2026-02-01T08:15:00Z',evidence_reference:'SUBLEDGER-FINAL'}];
const subledgerReconciliationLines=[];
const ctx={settings:{ledgerInventoryReconciled:true,ledgerSubledgerReconciled:true,ledgerReportsApproved:true},
 accountingIsValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(new Date(v+'T00:00:00Z').getTime()),
 getAll:async name=>({chart_accounts:accounts,journal_lines:lines,journal_entries:entries,opening_balance_versions:[{id:'OB',status:'posted',effective_date:'2026-01-01',journal_id:'OPEN',reason:'Saldo awal sesuai neraca saldo',evidence_reference:'OPENING-TRIAL-BALANCE',debit_total:2000,credit_total:2000,created_by:'USER-ACCOUNTANT',posted_by:'USER-ACCOUNTANT',posted_at:'2026-01-01T02:00:00Z'}],change_history:signoffs,app_users:signoffUsers,inventory_movements:inventoryMovements,inventory_items:inventoryItems,inventory_counts:inventoryCounts,inventory_count_lines:inventoryCountLines,subledger_parties:subledgerParties,bk_rekening:bkMasters,subledger_reconciliations:subledgerReconciliations,subledger_reconciliation_lines:subledgerReconciliationLines})[name]||[],
 getAccountingTransactions:async()=>legacy,calculateInventoryPositionFromRows:inventoryPositionHelper,buildSubledgerReconciliationSnapshot:subledgerSnapshotHelper,accountingSnapshotFingerprint:vm.runInNewContext('('+extractFunction('accountingSnapshotFingerprint')+')')};
const calc=vm.runInNewContext('('+source+')',ctx);
(async()=>{
 signoffs=[
 {action:'LEDGER_INVENTORY_RECONCILED',target_id:'COUNT-1',as_of_date:'2026-01-31',evidence_reference:'INV-RECON-2026-01',reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:00:00Z'},
 {action:'LEDGER_SUBLEDGER_RECONCILED',target_id:'SUBREC-1',as_of_date:'2026-01-31',evidence_reference:'SUBLEDGER-RECON-2026-01',reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:05:00Z'}
 ];
 const preapproval=await calc('2026-01-02','2026-01-31');
 const reportFingerprint=preapproval.readiness.report_snapshot_fingerprint;
 assert.ok(reportFingerprint,'report snapshot fingerprint must be generated');
 signoffs.push({action:'LEDGER_REPORTS_APPROVED',period_from:'2026-01-02',period_to:'2026-01-31',evidence_reference:'REPORT-SIGNOFF-2026-01',snapshot_fingerprint:reportFingerprint,reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:10:00Z'});
 const result=await calc('2026-01-02','2026-01-31');
 assert.equal(result.posted_journal_count,4);assert.equal(result.draft_journal_count,1);
 assert.equal(result.income_statement.revenue,1000);assert.equal(result.income_statement.cogs,400);
 assert.equal(result.income_statement.operating_expenses,200);assert.equal(result.income_statement.gross_profit,600);
 assert.equal(result.income_statement.net_profit,400);
 assert.equal(result.cash_flow.inflow,1000);assert.equal(result.cash_flow.outflow,200);assert.equal(result.cash_flow.net,800);
 assert.equal(result.trial_balance.total_debit,3000,'trial balance includes posted asset and P&L debit balances');assert.equal(result.trial_balance.total_credit,3000,'trial balance includes posted liability/equity and revenue credit balances');assert.equal(result.trial_balance.balanced,true);
 assert.equal(result.balance_sheet.assets,2400,'balance sheet includes opening cash and item-level inventory net of HPP');assert.equal(result.balance_sheet.total_liabilities_equity,2400);assert.equal(result.balance_sheet.balanced,true);
 assert.equal(result.readiness.ready,true);
 assert.ok(result.readiness.report_snapshot_fingerprint);
 const stableFingerprint=result.readiness.report_snapshot_fingerprint;
 lines[0].debit=1001;
 const changedLedger=await calc('2026-01-02','2026-01-31');
 assert.notEqual(changedLedger.readiness.report_snapshot_fingerprint,stableFingerprint,'ledger changes must invalidate report approval fingerprint');
 lines[0].debit=1000;
 assert.equal(result.readiness.inventory_hpp_backed,true);
 assert.equal(result.readiness.inventory_count_verified,true);
 assert.equal(result.readiness.inventory_count_matches_ledger,true);
 assert.equal(result.readiness.inventory_value_matches_control,true);
 const openingInventoryLine=lines.find(line=>line.id==='L11');openingInventoryLine.debit=900;
 const inventoryControlMismatch=await calc('2026-01-02','2026-01-31');
 assert.equal(inventoryControlMismatch.readiness.inventory_value_matches_control,false,'item-level stock value must reconcile to account 1105');
 openingInventoryLine.debit=1000;
 assert.equal(result.readiness.subledger_reconciliation_verified,true);
 assert.equal(result.readiness.subledger_reconciliation_matches_ledger,true);
 inventoryCountLines[0].physical_quantity=2;
 const physicalVariance=await calc('2026-01-02','2026-01-31');
 assert.equal(physicalVariance.readiness.inventory_count_matches_ledger,false,'physical count variance must block inventory readiness');
 inventoryCountLines[0].physical_quantity=3;
 inventoryMovements.push({id:'INV-LATE-CHANGE',item_id:'ITEM-1',tanggal:'2026-01-31',movement_type:'purchase_in',qty_in:1,qty_out:0,unit_cost:200,total_cost:200,status:'posted',posted_at:'2026-02-02T01:00:00Z'});
 const staleCount=await calc('2026-01-02','2026-01-31');
 assert.equal(staleCount.readiness.inventory_count_matches_ledger,false,'new ledger movements must invalidate an old count snapshot');
 inventoryMovements.pop();
 lines.push({id:'SUB-UNASSIGNED',journal_id:'J-SUB',account_code:'1104',debit:100,credit:0,status:'posted',tanggal:'2026-01-31'});
 lines.push({id:'SUB-CASH',journal_id:'J-SUB',account_code:'1101',debit:0,credit:100,status:'posted',tanggal:'2026-01-31'});
 const unassignedSubledger=await calc('2026-01-02','2026-01-31');
 assert.equal(unassignedSubledger.readiness.subledger_reconciliation_matches_ledger,false,'unassigned receivable lines must invalidate subledger reconciliation');
 lines.splice(-2,2);

 // Individual reviewer identity must resolve to an active authorized account.
 signoffUsers[0].active=true;
 signoffs=[
  {action:'LEDGER_INVENTORY_RECONCILED',target_id:'COUNT-1',as_of_date:'2026-01-31',evidence_reference:'INV-RECON-2026-01',reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:00:00Z'},
  {action:'LEDGER_SUBLEDGER_RECONCILED',target_id:'SUBREC-1',as_of_date:'2026-01-31',evidence_reference:'SUBLEDGER-RECON-2026-01',reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:05:00Z'},
  {action:'LEDGER_REPORTS_APPROVED',period_from:'2026-01-02',period_to:'2026-01-31',evidence_reference:'REPORT-SIGNOFF-2026-01',snapshot_fingerprint:reportFingerprint,reviewer:'accounting-reviewer',reviewer_user_id:'USER-REVIEWER',reviewer_role:'reviewer',changed_at:'2026-02-01T08:10:00Z'}
 ];
 const authorized=await calc('2026-01-02','2026-01-31');
 assert.equal(authorized.readiness.ready,true,'signoff must resolve to an active reviewer account');
 signoffs[0].reviewer_user_id='UNKNOWN-USER';
 const forgedReviewer=await calc('2026-01-02','2026-01-31');
 assert.equal(forgedReviewer.readiness.ready,false,'free-text reviewer name without an active user identity must not authorize reports');
 signoffs[0].reviewer_user_id='USER-REVIEWER';
 signoffUsers[0].active=false;
 const disabledReviewer=await calc('2026-01-02','2026-01-31');
 assert.equal(disabledReviewer.readiness.ready,false,'disabled reviewer account must not authorize reports');
 signoffUsers[0].active=true;

 const approvedSignoffs=signoffs;signoffs=[];
 const missingEvidence=await calc('2026-01-02','2026-01-31');
 assert.equal(missingEvidence.readiness.ready,false,'readiness flags without dated audit evidence must not activate official reports');
 assert.ok(missingEvidence.readiness.reasons.some(reason=>reason.includes('Bukti audit rekonsiliasi persediaan/HPP')));
 signoffs=approvedSignoffs;
 entries.find(entry=>entry.id==='COGS').source_type='manual_adjustment';
 const invalidHpp=await calc('2026-01-02','2026-01-31');
 assert.equal(invalidHpp.readiness.ready,false,'posted HPP outside inventory ledger must block official report readiness');
 assert.equal(invalidHpp.readiness.inventory_hpp_backed,false);
 assert.ok(invalidHpp.readiness.reasons.some(reason=>reason.includes('HPP belum seluruhnya berasal')));
 entries.find(entry=>entry.id==='COGS').source_type='inventory';
 legacy=[...legacy,{id:'UNPOSTED',import_source:'FILE',tanggal:'2026-01-06'}];
 const blocked=await calc('2026-01-02','2026-01-31');
 assert.equal(blocked.readiness.ready,false);assert.equal(blocked.readiness.legacy_posted_count,1);assert.equal(blocked.readiness.legacy_source_count,2);
 assert.ok(blocked.readiness.reasons.some(x=>x.includes('1/2')));
 assert.equal(blocked.income_statement.net_profit,400,'draft journals must not affect ledger report');
 const page=html.slice(html.indexOf('async function loadLaporan()'),html.indexOf('async function exportLaporanExcel()'));
 assert.ok(page.includes('renderLedgerReportReadiness(from,to,ledgerResult)')&&/calcFinancials\s*\(\s*from\s*,\s*to\s*\)/.test(page),'legacy reports must remain alongside ledger preview');

 const builderStart=html.indexOf('function buildLedgerLaporanRows('),builderEnd=html.indexOf('async function loadLaporan(',builderStart);
 assert.ok(builderStart>=0&&builderEnd>builderStart,'ledger report row builder missing');
 const builderSource=html.slice(builderStart,builderEnd).trim().replace('function buildLedgerLaporanRows(','function(');
 const builder=vm.runInNewContext('('+builderSource+')',{});
 const pnlRows=builder(result,'labarugi').rows;
 assert.equal(pnlRows.find(x=>x.label==='Laba Bersih').value,400);
 const balanceRows=builder(result,'neraca').rows;
 assert.equal(balanceRows.find(x=>x.label==='Total Aset').value,2400,'rendered balance sheet must include opening cash and reconciled inventory');
 const cashRows=builder(result,'arus').rows;
 assert.equal(cashRows.find(x=>x.label==='Kenaikan / (Penurunan) Kas').value,800);
 const explanationRows=builder(result,'penjelasan').rows;
 assert.ok(explanationRows.some(x=>String(x.note||'').includes('Saldo pembuka posted: Ya')));
 const loadStart=html.indexOf('async function loadLaporan()'),loadEnd=html.indexOf('async function exportLaporanExcel()',loadStart);
 const loadSource=html.slice(loadStart,loadEnd);
 assert.ok(loadSource.includes('ledgerResult.readiness.ready')&&loadSource.includes('buildLedgerLaporanRows')&&loadSource.includes('buildLaporanRows'),'official report basis must switch only after readiness');
 assert.ok(loadSource.includes("reportBasis=ledgerActive?'ledger_posted_only':'legacy_transactions'"));
 assert.ok(html.includes('Basis: Ledger · Jurnal Posted')&&html.includes('Basis: Transaksi Legacy'),'basis must be visible in report');
 assert.ok(html.includes('const basisText=L.basis==='),'basis must be included in exports');

 const loadFunctionSource=loadSource.trim().replace(/^async function loadLaporan\(\)/,'async function()');
 async function exerciseLoadLaporan(options={}){
  const elements={
   lapFrom:{value:options.from||'2026-01-02'},
   lapTo:{value:options.to||'2026-01-31'},
   laporanContent:{innerHTML:''},
   ledgerReportReadiness:{innerHTML:'',textContent:''}
  };
  const calls={ledger:0,legacy:0,ledgerBuilder:0,legacyBuilder:0,readiness:0};
  const context={
   document:{getElementById:id=>elements[id]||null},
   settings:{periode:'2026',namaUsaha:'KOPMEN DOM TEST'},
   currentLap:'labarugi',
   _lastLaporan:null,
   todayStr:()=> '2026-01-31',
   formatTgl:value=>String(value),
   reportTitle:()=> 'Laporan Laba Rugi',
   toast:()=>{},
   calcLedgerFinancials:async()=>{
    calls.ledger++;
    if(options.fail)throw new Error('ledger fixture failure');
    return {readiness:{ready:options.ready===true}};
   },
   renderLedgerReportReadiness:async()=>{calls.readiness++;},
   calcFinancials:async()=>{calls.legacy++;return {basis:'legacy-fixture'};},
   buildLedgerLaporanRows:()=>{calls.ledgerBuilder++;return {rows:[{label:'LEDGER ROW',value:111}],meta:{}};},
   buildLaporanRows:()=>{calls.legacyBuilder++;return {rows:[{label:'LEGACY ROW',value:222}],meta:{}};},
   renderLaporanTable:rows=>'<table>'+rows.map(row=>row.label).join('|')+'</table>'
  };
  const load=vm.runInNewContext('('+loadFunctionSource+')',context);
  await load();
  return {last:context._lastLaporan,html:elements.laporanContent.innerHTML,readinessText:elements.ledgerReportReadiness.textContent,calls};
 }
 const domLegacy=await exerciseLoadLaporan();
 assert.equal(domLegacy.last.basis,'legacy_transactions','not-ready ledger must keep legacy report basis');
 assert.equal(domLegacy.calls.legacy,1);assert.equal(domLegacy.calls.legacyBuilder,1);assert.equal(domLegacy.calls.ledgerBuilder,0);
 assert.ok(domLegacy.html.includes('Basis: Transaksi Legacy')&&domLegacy.html.includes('LEGACY ROW'));
 const domLedger=await exerciseLoadLaporan({ready:true});
 assert.equal(domLedger.last.basis,'ledger_posted_only','ready ledger must drive official report basis');
 assert.equal(domLedger.calls.legacy,0);assert.equal(domLedger.calls.ledgerBuilder,1);assert.equal(domLedger.calls.legacyBuilder,0);
 assert.ok(domLedger.html.includes('Basis: Ledger · Jurnal Posted')&&domLedger.html.includes('LEDGER ROW'));
 const domFailure=await exerciseLoadLaporan({fail:true});
 assert.equal(domFailure.last.basis,'legacy_transactions','ledger calculation failure must safely fall back to legacy');
 assert.equal(domFailure.calls.legacy,1);assert.equal(domFailure.calls.ledgerBuilder,0);
 assert.ok(domFailure.readinessText.includes('ledger fixture failure'));
 const domInvalid=await exerciseLoadLaporan({from:'2026-02-01',to:'2026-01-31'});
 assert.equal(domInvalid.last,null,'invalid date range must not create a report');
 assert.equal(domInvalid.calls.ledger,0);assert.equal(domInvalid.calls.legacy,0);
 assert.ok(domInvalid.html.includes('Rentang laporan tidak valid'));


 
 // Exercise the real Excel/PDF export functions with controlled browser/library adapters.
 const exportStart=html.indexOf('async function exportLaporanExcel()');
 const exportEnd=html.indexOf('// ===================== DASHBOARD CHARTS',exportStart);
 assert.ok(exportStart>=0&&exportEnd>exportStart,'report export functions missing');
 const exportSource=html.slice(exportStart,exportEnd);
 const excelStart=exportSource.indexOf('async function exportLaporanExcel()');
 const pdfStart=exportSource.indexOf('async function exportLaporanPDF()');
 assert.ok(excelStart>=0&&pdfStart>excelStart,'Excel/PDF export functions missing');
 const excelFunction=exportSource.slice(excelStart,pdfStart).trim().replace(/^async function exportLaporanExcel\(\)/,'async function()');
 const pdfFunction=exportSource.slice(pdfStart).trim().replace(/^async function exportLaporanPDF\(\)/,'async function()');
 async function exerciseReportExport(kind,basis){
  const saved=[],toastMessages=[],sheets=[],pdfHosts=[];
  const host={style:{},_html:'',set innerHTML(value){this._html=value;},get innerHTML(){return this._html;},querySelector:selector=>({selector,html:host._html})};
  const XLSX={
   utils:{
    aoa_to_sheet:data=>{sheets.push(data);return {data};},
    book_new:()=>({SheetNames:[],Sheets:{}}),
    book_append_sheet:(wb,ws,name)=>{wb.SheetNames.push(name);wb.Sheets[name]=ws;}
   },
   write:()=>new Uint8Array([1,2,3])
  };
  const html2pdf=()=>({
   set(options){this.options=options;return this;},
   from(node){this.node=node;return this;},
   outputPdf:async()=>new Blob(['pdf-test'],{type:'application/pdf'}),
   save:async()=>{}
  });
  const context={
   _lastLaporan:{
    usaha:'KOPMEN TEST',title:'Laporan Laba Rugi',periodeText:'Januari 2026',
    basis,type:'labarugi',to:'2026-01-31',
    rows:[{label:'Laba Bersih',value:400,bold:true}]
   },
   XLSX,html2pdf,Blob,
   saveOutputFile:async(blob,name)=>{saved.push({blob,name});},
   toast:(message)=>toastMessages.push(message),
   formatRp:value=>'Rp '+Number(value||0).toLocaleString('id-ID'),
   formatTgl:()=> '29/11/2026',
   todayStr:()=> '2026-11-29',
   console:{error:()=>{}},
   document:{
    getElementById:id=>id==='pdfExportHost'?null:null,
    createElement:()=>host,
    body:{appendChild:node=>pdfHosts.push(node)}
   }
  };
  const fn=vm.runInNewContext(kind==='excel'?'('+excelFunction+')':'('+pdfFunction+')',context);
  await fn();
  if(kind==='excel'){
   assert.equal(sheets.length,1,'Excel export must create one worksheet');
   assert.equal(sheets[0][3][0],basis==='ledger_posted_only'?'Basis: Ledger · Jurnal Posted':'Basis: Transaksi Legacy','Excel export must label the selected report basis');
   assert.equal(saved.length,1,'Excel export must save the generated workbook');
   assert.match(saved[0].name,/\.xlsx$/);
  }else{
   assert.equal(pdfHosts.length,1,'PDF export must attach a render host');
   assert.ok(host.innerHTML.includes(basis==='ledger_posted_only'?'Basis: Ledger · Jurnal Posted':'Basis: Transaksi Legacy'),'PDF export must label the selected report basis');
   assert.ok(host.innerHTML.includes('Laba Bersih'),'PDF export must retain report rows');
   assert.equal(saved.length,1,'PDF export must save the generated PDF');
   assert.match(saved[0].name,/\.pdf$/);
  }
 }
 for(const basis of ['ledger_posted_only','legacy_transactions']){
  await exerciseReportExport('excel',basis);
  await exerciseReportExport('pdf',basis);
 }

 console.log('Ledger report engine tests: posted-only P&L, balance sheet, cash flow, trial balance, draft exclusion and readiness gate loadLaporan DOM fallback, Excel export and PDF export basis passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
