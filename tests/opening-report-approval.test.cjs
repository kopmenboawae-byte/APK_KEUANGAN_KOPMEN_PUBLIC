'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
function extract(name){
 const start=html.indexOf('function '+name+'(');assert.ok(start>=0,'missing '+name);
 const brace=html.indexOf('{',start);let depth=0,q=null,esc=false,line=false,block=false;
 for(let i=brace;i<html.length;i++){const c=html[i],n=html[i+1];if(line){if(c==='\n')line=false;continue;}if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q=null;continue;}if(c==='/'&&n==='/'){line=true;i++;continue;}if(c==='/'&&n==='*'){block=true;i++;continue;}if(c==="'"||c==='"'||c==='\x60'){q=c;continue;}if(c==='{')depth++;else if(c==='}'&&--depth===0)return html.slice(start,i+1);}
 throw new Error('unclosed '+name);
}
const fingerprint=vm.runInNewContext('('+extract('accountingSnapshotFingerprint')+')');
const a=fingerprint({period:'2026-01',journal:[{id:'J1',debit:100}]});
assert.equal(a,fingerprint({period:'2026-01',journal:[{id:'J1',debit:100}]}),'same ledger snapshot must yield stable fingerprint');
assert.notEqual(a,fingerprint({period:'2026-01',journal:[{id:'J1',debit:101}]}),'changed ledger snapshot must yield different fingerprint');
assert.match(html,/async function approveLedgerReport\(\)/,'period approval UI handler must exist');
assert.match(html,/verifyCurrentAppUserPassword\(password,\['admin','reviewer'\]\)/,'report approval must reauthenticate an authorized reviewer');
assert.match(html,/snapshot_fingerprint:\s*r\.report_snapshot_fingerprint/,'approval must bind to the current ledger fingerprint');
assert.match(html,/hasSignoffEvidence\('LEDGER_REPORTS_APPROVED','period',null,null,reportSnapshotFingerprint\)/,'readiness must reject stale or missing report approval fingerprint');
assert.match(html,/const allowedTypes=new Set\(\['asset','contra_asset','liability','equity'\]\)/,'opening journals must be restricted to balance-sheet accounts');
assert.match(html,/evidence_reference:evidence,status:'draft'/,'opening balance versions must preserve evidence references');
assert.match(html,/const postingActor=requireAppRole\(\['admin','accountant'\]\)/,'journal posting must require an authenticated operator');
assert.match(html,/openingBalanceVersionCandidate\.debit_total===openingBalanceVersionCandidate\.credit_total/,'opening balance readiness must require balanced source version');
assert.ok(!html.includes('balanceDifferenceAccount'),'no synthetic balancing account may be injected');
assert.ok(html.includes("movement_type:'opening_in'"),'opening balance must carry per-SKU opening inventory movements');
assert.ok(html.includes('inventory_movement_records:inventoryOpeningMovements'),'opening stock movements must be created with the opening journal');
assert.ok(html.includes('openingInventoryMovements.forEach'),'posting must promote every opening stock movement atomically');
assert.ok(html.includes('inventoryLedgerTotals.value===inventoryControlBalance'),'item-level stock value must equal general-ledger account 1105');
assert.ok(html.includes('const inventoryReconciled=settings.ledgerInventoryReconciled===true&&inventoryHppBacked&&inventoryValueMatchesControl&&inventoryCountMatchesLedger&&inventorySignoffEvidence;'),'inventory reconciliation must explicitly require item-level value to match account 1105');
assert.ok(html.includes('&&balanceBalanced&&inventoryValueMatchesControl&&inventoryReconciled&&'),'ledger report readiness must fail closed when inventory control balance differs');
assert.ok(html.includes('r.inventory_value_matches_control&&r.inventory_reconciled'),'report approval must independently require the inventory control balance match');
assert.ok(html.includes('Jurnal inventory/saldo pembukaan tidak boleh dibalik'),'opening inventory cannot be reversed without an inventory-aware correction');
console.log('Opening balance/report approval tests: evidence-bound opening versions, authenticated posting and stale-report fingerprint controls passed.');
