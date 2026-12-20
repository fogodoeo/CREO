'use strict';
const {randomUUID}=require('node:crypto');

// A sale made before buyerSaleId existed may be linked to a library or a
// transfer PDF much later. Give it a real random identity for ownership and
// signatures, without turning that bookkeeping step into a new payment,
// delivery reservation, or notification. A genuine auction always mints a
// plain UUID and must never use this path.
const migration=/^backfill1-([uen])-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function freeze(item){
 if(item.buyerSaleId)return item;
 const kind=item.buyerSaleId===''?'e':item.buyerSaleId===null?'n':'u';
 return {...item,buyerSaleId:'backfill1-'+kind+'-'+randomUUID()};
}
function operationalItem(item){
 const match=migration.exec(item?.buyerSaleId);
 if(!match)return item;
 const result={...item};
 if(match[1]==='u')delete result.buyerSaleId;
 else result.buyerSaleId=match[1]==='n'?null:'';
 return result;
}
function operationalId(item){return operationalItem(item)?.buyerSaleId||'';}
module.exports={freeze,operationalItem,operationalId};
