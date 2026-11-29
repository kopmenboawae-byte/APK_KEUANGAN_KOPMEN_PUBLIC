'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
function extract(name,isAsync=false){
 const marker=(isAsync?'async function ':'function ')+name+'(';const start=html.indexOf(marker);assert.ok(start>=0,'missing '+name);
 const brace=html.indexOf('{',start);let depth=0,q=null,esc=false,line=false,block=false;
 for(let i=brace;i<html.length;i++){const c=html[i],n=html[i+1];if(line){if(c==='\n')line=false;continue;}if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}if(q){if(esc){esc=false;continue;}if(c==='\\'){esc=true;continue;}if(c===q)q=null;continue;}if(c==='/'&&n==='/'){line=true;i++;continue;}if(c==='/'&&n==='*'){block=true;i++;continue;}if(c==="'"||c==='"'||c==='\x60'){q=c;continue;}if(c==='{')depth++;else if(c==='}'&&--depth===0)return html.slice(start,i+1);}
 throw new Error('unclosed '+name);
}
const dateFn=extract('accountingIsValidDate');
const calcFn=extract('calculateInventoryPositionFromRows');
const ctx={};vm.runInNewContext(dateFn+'\n'+calcFn+'\nglobalThis.calculate=calculateInventoryPositionFromRows;',ctx);
const calculate=ctx.calculate;
const rows=[
 {id:'P1',item_id:'I1',tanggal:'2026-01-01',movement_type:'purchase_in',qty_in:10,qty_out:0,unit_cost:100,total_cost:1000,status:'posted',posted_at:'2026-01-01T01:00:00Z'},
 {id:'P2',item_id:'I1',tanggal:'2026-01-02',movement_type:'purchase_in',qty_in:10,qty_out:0,unit_cost:300,total_cost:3000,status:'posted',posted_at:'2026-01-02T01:00:00Z'},
 {id:'S1',item_id:'I1',tanggal:'2026-01-03',movement_type:'sale_out',qty_in:0,qty_out:5,unit_cost:200,total_cost:1000,status:'posted',posted_at:'2026-01-03T01:00:00Z'},
 {id:'D1',item_id:'I1',tanggal:'2026-01-04',movement_type:'sale_out',qty_in:0,qty_out:99,unit_cost:200,total_cost:19800,status:'draft'}
];
const position=calculate(rows,'I1','2026-01-31');
assert.equal(position.quantity,15,'draft movements must not affect stock');
assert.equal(position.value,3000,'weighted-average inventory value must reconcile');
assert.equal(position.average_cost,200);
assert.equal(position.last_date,'2026-01-03');
const openingPosition=calculate([{id:'OPEN-1',item_id:'OPEN-ITEM',tanggal:'2026-01-01',movement_type:'opening_in',qty_in:4,qty_out:0,unit_cost:50,total_cost:200,status:'posted'}],'OPEN-ITEM','2026-01-31');
assert.equal(openingPosition.quantity,4,'opening stock movements must initialize item quantities');
assert.equal(openingPosition.value,200,'opening stock must carry item-level historical value');
assert.ok(html.includes('inventory_opening_movement_ids'),'opening balance versions must preserve linked per-SKU movement IDs');
assert.ok(html.includes('openingInventoryTotal'),'opening balance UI must show total per-SKU valuation');
assert.ok(html.includes('Detail opening inventory tidak sama dengan debit akun 1105.'),'opening stock must tie exactly to control account 1105');
const adjustmentRows=[
 {id:'AI',item_id:'I2',tanggal:'2026-02-01',movement_type:'adjustment_in',qty_in:1,qty_out:0,unit_cost:200,total_cost:200,status:'posted',posted_at:'2026-02-01T01:00:00Z'},
 {id:'AO',item_id:'I2',tanggal:'2026-02-02',movement_type:'adjustment_out',qty_in:0,qty_out:1,unit_cost:200,total_cost:200,status:'posted',posted_at:'2026-02-02T01:00:00Z'}
];
const adjusted=calculate(adjustmentRows,'I2','2026-02-28');
assert.equal(adjusted.quantity,0,'adjustment in/out must update quantity');
assert.equal(adjusted.value,0,'adjustment in/out must update inventory value');
assert.ok(html.includes("account_code:'6198'"),'inventory loss must use a dedicated variance expense account');
assert.ok(html.includes("account_code:'4192'"),'inventory surplus must use a separate variance income account');
assert.ok(html.includes("LEDGER_INVENTORY_RECONCILED"),'physical count verification must create dated signoff evidence');
assert.ok(html.includes("status==='variance'"),'count variance must not be signed off as reconciled');

assert.equal(calculate(rows,'I1','2026-01-02').quantity,20,'as-of date must exclude later movements');
assert.equal(calculate(rows,'UNKNOWN','2026-01-31').quantity,0);
assert.throws(()=>calculate([...rows,{id:'BAD',item_id:'I1',tanggal:'2026-01-05',movement_type:'sale_out',qty_in:0,qty_out:16,total_cost:3200,status:'posted'}],'I1','2026-01-31'),/melebihi stok/);
assert.throws(()=>calculate([...rows,{id:'BAD-COST',item_id:'I1',tanggal:'2026-01-05',movement_type:'sale_out',qty_in:0,qty_out:1,total_cost:1,status:'posted'}],'I1','2026-01-31'),/tidak konsisten/);
assert.throws(()=>calculate([...rows,{id:'BAD-TYPE',item_id:'I1',tanggal:'2026-01-05',movement_type:'adjustment',qty_in:1,qty_out:0,total_cost:10,status:'posted'}],'I1','2026-01-31'),/belum didukung/);
assert.ok(html.includes("if(all.some(row=>String(row.item_id)===String(itemId)&&row.status==='draft'))"),'one open movement draft per item must prevent competing stock reservations');
assert.ok(html.includes("if(['inventory','opening_balance'].includes(original.source_type))throw new Error"),'generic journal reversal must reject inventory and opening-balance journals to protect the stock subledger');
assert.ok(html.includes("status:'posted',posted_at:now"),'posting must promote linked inventory movement');
assert.ok(html.includes("status:'void',voided_at:now"),'voiding a journal draft must void its linked inventory movement');
assert.ok(html.includes("if(['inventory','opening_balance'].includes(detail.source_type))stores.push('inventory_movements')"),'inventory and opening-balance journals must include linked stock movements in the same IndexedDB transaction');
const actionSource=extract('journalActionHtml').replace(/^function journalActionHtml\\(/,'function(');
const journalAction=vm.runInNewContext('('+actionSource+')',{accountingEscapeHtml:value=>String(value)});
assert.match(journalAction({id:'INV-1',status:'posted',source_type:'inventory'}),/Koreksi melalui mutasi persediaan/);
assert.doesNotMatch(journalAction({id:'INV-1',status:'posted',source_type:'inventory'}),/Balik/,'inventory journals must not expose a generic reversal button');
assert.match(journalAction({id:'MAN-1',status:'posted',source_type:'manual_adjustment'}),/Balik/,'ordinary manual journals retain their reversal action');
assert.ok(html.includes('id="inventoryMovementDate" type="date" class="form-control" required onchange="updateInventoryMovementPreview()"'),'changing the movement date must refresh its stock preview');
assert.ok(html.includes("const postingActor=requireAppRole(['admin','accountant'])"),'journal posting must require an authorized operator');
assert.ok(html.includes("createIndex('source_key','source_key',{unique:true})"),'inventory source key must be unique for idempotency');
console.log('Inventory ledger tests: moving-average costing, as-of balances, draft exclusion, negative-stock prevention and source-linked posting safeguards passed.');
