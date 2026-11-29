'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {indexedDB}=require('fake-indexeddb'),html=fs.readFileSync('index.html','utf8');
function extract(name,isAsync=false){
 const marker=(isAsync?'async function ':'function ')+name+'(';const start=html.indexOf(marker);assert.ok(start>=0,'missing '+name);
 const brace=html.indexOf('{',start);let depth=0,q=null,esc=false,line=false,block=false;
 for(let i=brace;i<html.length;i++){const c=html[i],n=html[i+1];if(line){if(c==='\n')line=false;continue;}if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q=null;continue;}if(c==='/'&&n==='/'){line=true;i++;continue;}if(c==='/'&&n==='*'){block=true;i++;continue;}if(c==="'"||c==='"'||c==='\x60'){q=c;continue;}if(c==='{')depth++;else if(c==='}'&&--depth===0)return html.slice(start,i+1);}
 throw new Error('unclosed '+name);
}
function install(ctx,name,isAsync=true){const src=extract(name,isAsync).replace(new RegExp('^(async )?function '+name+'\\('),'$1function(');ctx[name]=vm.runInNewContext('('+src+')',ctx);}
function open(name){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{const d=r.result;const entries=d.createObjectStore('journal_entries',{keyPath:'id'});entries.createIndex('source_key','source_key',{unique:true});const lines=d.createObjectStore('journal_lines',{keyPath:'id'});lines.createIndex('journal_id','journal_id',{unique:false});d.createObjectStore('opening_balance_versions',{keyPath:'id'});d.createObjectStore('bk_accountability',{keyPath:'id'});const inv=d.createObjectStore('inventory_movements',{keyPath:'id'});inv.createIndex('source_key','source_key',{unique:true});d.createObjectStore('chart_accounts',{keyPath:'code'});d.createObjectStore('accounting_periods',{keyPath:'id'});d.createObjectStore('audit_log',{keyPath:'id',autoIncrement:true});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function putRaw(db,store,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function allRaw(db,store){return new Promise((resolve,reject)=>{const tx=db.transaction(store),r=tx.objectStore(store).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
async function run(){
 const db=await open('opening-inventory-'+Date.now());let seq=0,lineSeq=0,openingBalanceRefreshes=0;
 for(const account of [{code:'1105',type:'asset'},{code:'3401',type:'equity'}])await putRaw(db,'chart_accounts',account);
 const validate=lines=>{let debit=0,credit=0;const normalized=lines.map((line,i)=>{debit+=Number(line.debit||0);credit+=Number(line.credit||0);return{...line,id:line.id||'JL-'+(++lineSeq),line_no:i+1};});if(debit!==credit||normalized.length<2)throw new Error('unbalanced');return{lines:normalized,debit_total:debit,credit_total:credit};};
 const ctx={db,indexedDB,currentAppUser:{id:'U-ACCOUNTANT',username:'acct1',role:'accountant'},
  accountingId:p=>p+'-'+(++seq),accountingIsValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||'')),
  accountingValidateJournalLines:validate,ensureAccountingFoundation:async()=>{},
  getAll:async store=>allRaw(db,store),getAllBkRekening:async()=>[],
  requireAppRole:roles=>({id:'U-ACCOUNTANT',username:'acct1',role:'accountant'}),
  getBkOutstandingBalance:async()=>({ledger_balance:0}),
  markDataChanged:()=>{},toast:()=>{},formatRp:v=>'Rp '+Number(v||0),
  prompt:()=> 'Test cancel opening draft',confirm:()=>true,
  loadAccountingWorkbench:async()=>{},loadInventoryLedger:async()=>{},loadInventoryOpeningBalances:async()=>{openingBalanceRefreshes++;},loadOpeningBalanceHistory:async()=>{},loadBkMasterTable:async()=>{}
 };
 const helperStart=html.indexOf('function calculateInventoryPositionFromRows('),helperEnd=html.indexOf('async function getInventoryPosition(',helperStart);
 const helper=vm.runInNewContext('('+html.slice(helperStart,helperEnd).trim()+')',{accountingIsValidDate:ctx.accountingIsValidDate});
 ctx.calculateInventoryPositionFromRows=helper;
 for(const name of ['getJournalEntryDetails','getInventoryPosition','createJournalDraft','saveOpeningBalanceVersion','postJournalEntry','postManualJournal','voidManualJournal'])install(ctx,name,true);
 const movement={id:'INV-OPEN-A',item_id:'ITEM-A',tanggal:'2026-01-01',movement_type:'opening_in',qty_in:10,qty_out:0,unit_cost:100,total_cost:1000,qty_before:0,value_before:0,qty_after:10,value_after:1000,status:'draft',evidence_reference:'OPEN-STOCK-SHEET',source_type:'opening_balance',source_id:null,source_key:null,created_at:'2026-01-01T00:00:00Z',created_by:'U-ACCOUNTANT'};
 const version=await ctx.saveOpeningBalanceVersion({effective_date:'2026-01-01',reason:'Saldo awal dari berita acara',evidence_reference:'OPENING-TRIAL-BALANCE',
  lines:[{account_code:'1105',debit:1000,credit:0},{account_code:'3401',debit:0,credit:1000}],inventory_opening_movements:[movement]});
 let records=await allRaw(db,'opening_balance_versions'),movements=await allRaw(db,'inventory_movements'),journals=await allRaw(db,'journal_entries');
 assert.equal(records.length,1);assert.equal(records[0].status,'draft');assert.equal(records[0].inventory_opening_movement_ids.length,1);
 assert.equal(movements[0].status,'draft');assert.equal(movements[0].journal_id,version.journal_id);
 assert.equal(journals[0].status,'draft');
 await ctx.postManualJournal(version.journal_id);
 const posted=await ctx.getJournalEntryDetails(version.journal_id);
 assert.equal(posted.status,'posted');assert.equal(openingBalanceRefreshes,1,'posting must refresh SKU opening-balance availability');
 records=await allRaw(db,'opening_balance_versions');movements=await allRaw(db,'inventory_movements');journals=await allRaw(db,'journal_entries');
 assert.equal(records[0].status,'posted');assert.equal(records[0].posted_by,'U-ACCOUNTANT');
 assert.equal(movements[0].status,'posted');assert.equal(movements[0].posted_by,'U-ACCOUNTANT');
 assert.equal(journals[0].status,'posted');assert.equal(journals[0].posted_by,'U-ACCOUNTANT');
 const firstJournalLines=(await allRaw(db,'journal_lines')).filter(line=>line.journal_id===version.journal_id);
 assert.equal(firstJournalLines.length,2);const firstLineIds=new Set(firstJournalLines.map(line=>line.id));
 const position=helper(movements,'ITEM-A','2026-01-31');assert.equal(position.quantity,10);assert.equal(position.value,1000);
 // A second opening draft can be voided; its linked movement must be voided atomically too.
 const second=await ctx.saveOpeningBalanceVersion({effective_date:'2026-01-02',reason:'Saldo awal barang kedua',evidence_reference:'OPENING-TRIAL-BALANCE-2',
  lines:[{account_code:'1105',debit:200,credit:0},{account_code:'3401',debit:0,credit:200}],
  inventory_opening_movements:[{...movement,id:'INV-OPEN-B',item_id:'ITEM-B',qty_in:2,unit_cost:100,total_cost:200,qty_after:2,value_after:200,source_id:null,source_key:null}]});
 const secondJournalLines=(await allRaw(db,'journal_lines')).filter(line=>line.journal_id===second.journal_id);
 assert.equal(secondJournalLines.length,2);assert.ok(secondJournalLines.every(line=>!firstLineIds.has(line.id)),'journal line IDs must be unique across separate journal drafts');
 await ctx.voidManualJournal(second.journal_id);
 assert.equal(openingBalanceRefreshes,2,'voiding a draft must refresh SKU opening-balance availability');
 records=await allRaw(db,'opening_balance_versions');movements=await allRaw(db,'inventory_movements');journals=await allRaw(db,'journal_entries');
 assert.equal(records.find(row=>row.id===second.id).status,'void');
 assert.equal(movements.find(row=>row.id==='INV-OPEN-B').status,'void');
 assert.equal(movements.find(row=>row.id==='INV-OPEN-A').status,'posted','voiding the second draft must not alter the first posted movement');
 assert.equal(journals.find(row=>row.id===version.journal_id).status,'posted');
 assert.equal(journals.find(row=>row.id===second.journal_id).status,'void');
 db.close();
 console.log('Opening inventory runtime tests: per-SKU opening valuation, control-account tie, authenticated posting and linked draft void passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
