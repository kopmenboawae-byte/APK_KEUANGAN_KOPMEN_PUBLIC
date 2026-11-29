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
function open(name){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('inventory_items',{keyPath:'id'});d.createObjectStore('inventory_movements',{keyPath:'id'});d.createObjectStore('inventory_counts',{keyPath:'id'});const lines=d.createObjectStore('inventory_count_lines',{keyPath:'id'});lines.createIndex('count_id','count_id',{unique:false});d.createObjectStore('change_history',{keyPath:'id',autoIncrement:true});d.createObjectStore('audit_log',{keyPath:'id',autoIncrement:true});d.createObjectStore('settings',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function putRaw(db,store,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function allRaw(db,store){return new Promise((resolve,reject)=>{const tx=db.transaction(store),r=tx.objectStore(store).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
async function run(){
 const name='inventory-count-runtime-'+Date.now(),db=await open(name);let seq=0,inputRows=[];
 const items=[
  {id:'I-A',sku:'A-001',name:'Barang A',unit:'pcs',active:true},
  {id:'I-B',sku:'B-001',name:'Barang B',unit:'dus',active:true}
 ];
 for(const item of items)await putRaw(db,'inventory_items',item);
 const movements=[
  {id:'P-A',item_id:'I-A',tanggal:'2026-01-01',movement_type:'purchase_in',qty_in:5,qty_out:0,unit_cost:100,total_cost:500,status:'posted',posted_at:'2026-01-01T01:00:00Z'},
  {id:'P-B',item_id:'I-B',tanggal:'2026-01-01',movement_type:'purchase_in',qty_in:2,qty_out:0,unit_cost:250,total_cost:500,status:'posted',posted_at:'2026-01-01T01:00:00Z'}
 ];
 for(const movement of movements)await putRaw(db,'inventory_movements',movement);
 await putRaw(db,'settings',{id:'app'});
 const elements={
  inventoryCountDate:{value:'2026-01-31'},inventoryCountEvidence:{value:'COUNT-SHEET-1'},
  inventoryCountSelect:{value:'',innerHTML:''},inventoryCountStatus:{textContent:''},
  inventoryCountReviewPanel:{style:{display:'none'}},inventoryCountLinesBody:{innerHTML:''},
  inventoryCountReviewerPassword:{value:'reviewer-pass',disabled:false},
  inventoryCountVerificationEvidence:{value:'SIGNED-COUNT-1',disabled:false}
 };
 const messages=[];
 const ctx={
  db,selectedInventoryCountId:null,settings:{id:'app',ledgerInventoryReconciled:false},
  accountingId:p=>p+'-'+(++seq),accountingIsValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!Number.isNaN(new Date(v+'T00:00:00Z').getTime()),
  calculateInventoryPositionFromRows:null,
  getAll:async store=>allRaw(db,store),
  requireAppRole:roles=>({id:'U-OP',username:'operator',role:'accountant'}),
  verifyCurrentAppUserPassword:async(password,roles)=>{assert.equal(password,'reviewer-pass');assert.equal(roles.join(','),'admin,reviewer');return{id:'U-REV',username:'reviewer1',role:'reviewer'};},
  formatRp:v=>'Rp '+Number(v||0),accountingEscapeHtml:v=>String(v??''),
  toast:(message,type)=>messages.push({message,type}),renderLedgerReportReadiness:async()=>{},
  document:{
   getElementById:id=>elements[id]||null,
   querySelectorAll:()=>inputRows,
   querySelector:()=>({disabled:false})
  }
 };
 const helperStart=html.indexOf('function calculateInventoryPositionFromRows('),helperEnd=html.indexOf('async function getInventoryPosition(',helperStart);
 const helper=vm.runInNewContext('('+html.slice(helperStart,helperEnd).trim()+')',{accountingIsValidDate:ctx.accountingIsValidDate});
 ctx.calculateInventoryPositionFromRows=helper;
 for(const [name,asyncFlag] of [['startInventoryCount',true],['loadInventoryCountReview',true],['saveInventoryCountLines',true],['verifyInventoryCount',true]])install(ctx,name,asyncFlag);
 const event={preventDefault(){}};
 await ctx.startInventoryCount(event);
 let counts=await allRaw(db,'inventory_counts'),lines=await allRaw(db,'inventory_count_lines');
 assert.equal(counts.length,1);assert.equal(counts[0].status,'draft');assert.equal(lines.length,2);
 assert.equal(lines.find(x=>x.item_id==='I-A').system_quantity,5);
 assert.equal(lines.find(x=>x.item_id==='I-B').system_value,500);
 inputRows=lines.map(line=>({value:String(line.system_quantity),getAttribute:name=>name==='data-count-line'?line.id:null}));
 await ctx.saveInventoryCountLines();
 counts=await allRaw(db,'inventory_counts');assert.equal(counts[0].status,'counted');
 await ctx.verifyInventoryCount();
 counts=await allRaw(db,'inventory_counts');lines=await allRaw(db,'inventory_count_lines');
 assert.equal(counts[0].status,'verified');assert.equal(counts[0].reviewed_by,'U-REV');
 assert.equal(counts[0].reviewer,'reviewer1');assert.equal(ctx.settings.ledgerInventoryReconciled,true);
 assert.ok(lines.every(line=>line.status==='verified'&&line.variance_qty===0));
 let history=await allRaw(db,'change_history');assert.equal(history.filter(x=>x.action==='LEDGER_INVENTORY_RECONCILED').length,1);
 assert.equal(history[0].reviewer_user_id,'U-REV');assert.equal(history[0].target_id,counts[0].id);
 // A later count with a physical variance must never create a reconciliation sign-off.
 elements.inventoryCountDate.value='2026-02-01';elements.inventoryCountEvidence.value='COUNT-SHEET-2';
 elements.inventoryCountVerificationEvidence.value='SIGNED-COUNT-2';
 await ctx.startInventoryCount(event);
 counts=await allRaw(db,'inventory_counts');const latest=counts.find(x=>x.as_of_date==='2026-02-01');
 lines=await allRaw(db,'inventory_count_lines');
 inputRows=lines.filter(x=>x.count_id===latest.id).map(line=>({value:String(line.item_id==='I-A'?4:line.system_quantity),getAttribute:name=>name==='data-count-line'?line.id:null}));
 await ctx.saveInventoryCountLines();
 counts=await allRaw(db,'inventory_counts');assert.equal(counts.find(x=>x.id===latest.id).status,'counted','newly created count session must be selected for editing');
 elements.inventoryCountReviewerPassword.value='reviewer-pass';
 await ctx.verifyInventoryCount();
 counts=await allRaw(db,'inventory_counts');const variance=counts.find(x=>x.id===latest.id);
 assert.equal(variance.status,'variance');assert.equal(variance.variance_count,1);assert.equal(ctx.settings.ledgerInventoryReconciled,false);
 history=await allRaw(db,'change_history');
 assert.equal(history.filter(x=>x.action==='LEDGER_INVENTORY_RECONCILED').length,1);
 assert.equal(history.filter(x=>x.action==='INVENTORY_COUNT_VARIANCE_REVIEWED').length,1);
 db.close();
 console.log('Inventory count runtime tests: item snapshots, saved physical quantities, reviewer-authenticated signoff and variance fail-closed passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
