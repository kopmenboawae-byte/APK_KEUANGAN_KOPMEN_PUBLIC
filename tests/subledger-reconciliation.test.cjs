'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {indexedDB}=require('fake-indexeddb'),html=fs.readFileSync('index.html','utf8');
function extract(name,isAsync=false){
 const marker=(isAsync?'async function ':'function ')+name+'(';const start=html.indexOf(marker);assert.ok(start>=0,'missing '+name);
 const brace=html.indexOf('{',start);let depth=0,q=null,esc=false,line=false,block=false;
 for(let i=brace;i<html.length;i++){const c=html[i],n=html[i+1];if(line){if(c==='\n')line=false;continue;}if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q=null;continue;}if(c==='/'&&n==='/'){line=true;i++;continue;}if(c==='/'&&n==='*'){block=true;i++;continue;}if(c==="'"||c==='"'||c==='\x60'){q=c;continue;}if(c==='{')depth++;else if(c==='}'&&--depth===0)return html.slice(start,i+1);}
 throw new Error('unclosed '+name);
}
function install(ctx,name,isAsync=false){const src=extract(name,isAsync).replace(new RegExp('^(async )?function '+name+'\\('),'$1function(');ctx[name]=vm.runInNewContext('('+src+')',ctx);}
function open(name){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('journal_lines',{keyPath:'id'});d.createObjectStore('subledger_parties',{keyPath:'id'});d.createObjectStore('bk_rekening',{keyPath:'id'});d.createObjectStore('subledger_reconciliations',{keyPath:'id'});const lines=d.createObjectStore('subledger_reconciliation_lines',{keyPath:'id'});lines.createIndex('reconciliation_id','reconciliation_id',{unique:false});d.createObjectStore('change_history',{keyPath:'id',autoIncrement:true});d.createObjectStore('audit_log',{keyPath:'id',autoIncrement:true});d.createObjectStore('settings',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function putRaw(db,store,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function allRaw(db,store){return new Promise((resolve,reject)=>{const tx=db.transaction(store),r=tx.objectStore(store).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
async function run(){
 const helperStart=html.indexOf('function buildSubledgerReconciliationSnapshot('),helperEnd=html.indexOf('function accountingId(',helperStart);
 assert.ok(helperStart>=0&&helperEnd>helperStart);
 const build=vm.runInNewContext('('+html.slice(helperStart,helperEnd).trim()+')');
 const parties=[{id:'M1',type:'member',code:'MEMBER:001',display_code:'001',name:'Anggota Satu',verification_status:'verified'},{id:'S1',type:'supplier',code:'SUPPLIER:ABC',name:'Pemasok ABC',verification_status:'verified'}];
 const bk=[{id:'BK1',nba:'13.208',nama:'Pemegang BK'}];
 const source=[
  {id:'L1',account_code:'1104',party_id:'M1',debit:1000,credit:0,status:'posted',tanggal:'2026-01-01'},
  {id:'L2',account_code:'2101',party_id:'S1',debit:0,credit:700,status:'posted',tanggal:'2026-01-02'},
  {id:'L3',account_code:'1106',bk_rekening_id:'BK1',debit:500,credit:0,status:'posted',tanggal:'2026-01-03'}
 ];
 const valid=build(source,parties,bk,'2026-01-31');
 assert.equal(valid.ready,true);assert.equal(valid.lines.length,3);
 assert.equal(valid.accounts.find(x=>x.account_code==='1104').ledger_balance,1000);
 assert.equal(valid.accounts.find(x=>x.account_code==='2101').subledger_balance,700);
 assert.equal(valid.accounts.find(x=>x.account_code==='1106').difference,0);
 const unassigned=build([...source,{id:'L4',account_code:'1104',debit:10,credit:0,status:'posted',tanggal:'2026-01-04'}],parties,bk,'2026-01-31');
 assert.equal(unassigned.ready,false);assert.equal(unassigned.unassigned_line_count,1);
 const unverified=build(source,[{...parties[0],verification_status:'pending_review'},parties[1]],bk,'2026-01-31');
 assert.equal(unverified.ready,false);assert.equal(unverified.invalid_line_count,1);
 const wrongParty=build(source,[{...parties[0],type:'supplier'},parties[1]],bk,'2026-01-31');
 assert.equal(wrongParty.ready,false);
 const unknownBk=build(source,parties,[],'2026-01-31');
 assert.equal(unknownBk.ready,false);
 
 const db=await open('subledger-reconciliation-'+Date.now());let seq=0;
 for(const party of parties)await putRaw(db,'subledger_parties',party);
 for(const holder of bk)await putRaw(db,'bk_rekening',holder);
 for(const line of source)await putRaw(db,'journal_lines',line);
 await putRaw(db,'settings',{id:'app'});
 const elements={
  subledgerReconciliationDate:{value:'2026-01-31'},subledgerReconciliationEvidence:{value:'SUBLEDGER-SHEET-1'},
  subledgerReconciliationSelect:{value:'',innerHTML:''},subledgerReconciliationStatus:{textContent:''},
  subledgerReconciliationReviewPanel:{style:{display:'none'}},subledgerReconciliationSummaryBody:{innerHTML:''},
  subledgerReconciliationLinesBody:{innerHTML:''},subledgerReconciliationReviewerPassword:{value:'reviewer-pass',disabled:false},
  subledgerReconciliationVerificationEvidence:{value:'SIGNED-SUBLEDGER-1',disabled:false}
 };
 const ctx={db,selectedSubledgerReconciliationId:null,settings:{id:'app',ledgerSubledgerReconciled:false},
  accountingId:p=>p+'-'+(++seq),accountingIsValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||'')),
  buildSubledgerReconciliationSnapshot:build,getAll:async store=>allRaw(db,store),
  requireAppRole:roles=>({id:'U-OP',username:'operator',role:'accountant'}),
  verifyCurrentAppUserPassword:async(password,roles)=>{assert.equal(password,'reviewer-pass');assert.equal(roles.join(','),'admin,reviewer');return{id:'U-REV',username:'reviewer1',role:'reviewer'};},
  formatRp:v=>'Rp '+Number(v||0),accountingEscapeHtml:v=>String(v??''),toast:()=>{},renderLedgerReportReadiness:async()=>{},
  document:{getElementById:id=>elements[id]||null,querySelector:()=>({disabled:false})}
 };
 for(const [name,flag] of [['startSubledgerReconciliation',true],['loadSubledgerReconciliationReview',true],['verifySubledgerReconciliation',true]])install(ctx,name,flag);
 const event={preventDefault(){}};
 await ctx.startSubledgerReconciliation(event);
 let records=await allRaw(db,'subledger_reconciliations');
 assert.equal(records.length,1);assert.equal(records[0].snapshot_ready,true);assert.equal(records[0].status,'draft');
 let recLines=await allRaw(db,'subledger_reconciliation_lines');assert.equal(recLines.length,3);
 await ctx.verifySubledgerReconciliation();
 records=await allRaw(db,'subledger_reconciliations');
 assert.equal(records[0].status,'verified');assert.equal(records[0].reviewed_by,'U-REV');assert.equal(ctx.settings.ledgerSubledgerReconciled,true);
 let history=await allRaw(db,'change_history');assert.equal(history.filter(x=>x.action==='LEDGER_SUBLEDGER_RECONCILED').length,1);
 assert.equal(history[0].target_id,records[0].id);assert.equal(history[0].reviewer_user_id,'U-REV');
 // New invalid/unassigned control-account activity must be held as a variance, never signed off.
 await putRaw(db,'journal_lines',{id:'L4',account_code:'1104',debit:50,credit:0,status:'posted',tanggal:'2026-02-01'});
 elements.subledgerReconciliationDate.value='2026-02-01';elements.subledgerReconciliationEvidence.value='SUBLEDGER-SHEET-2';
 elements.subledgerReconciliationVerificationEvidence.value='SIGNED-SUBLEDGER-2';elements.subledgerReconciliationReviewerPassword.value='reviewer-pass';
 await ctx.startSubledgerReconciliation(event);
 await ctx.verifySubledgerReconciliation();
 records=await allRaw(db,'subledger_reconciliations');const variance=records.find(x=>x.as_of_date==='2026-02-01');
 assert.equal(variance.status,'variance');assert.equal(variance.snapshot_ready,false);assert.equal(ctx.settings.ledgerSubledgerReconciled,false);
 history=await allRaw(db,'change_history');assert.equal(history.filter(x=>x.action==='LEDGER_SUBLEDGER_RECONCILED').length,1);assert.equal(history.filter(x=>x.action==='SUBLEDGER_RECONCILIATION_VARIANCE').length,1);
 db.close();
 console.log('Subledger reconciliation tests: party/BK completeness, verified identities, snapshot staleness and variance fail-closed passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
