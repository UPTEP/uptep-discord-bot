import test from 'node:test';import assert from 'node:assert/strict';
import {Hunts} from '../src/hunts.js';import {Floods,troopsTotal,floodDmLine} from '../src/floods.js';

test('troop totals follow the site rule (first line, comma separated, unreadable = null)',()=>{
 assert.equal(troopsTotal('13 294 Jeunes Soldates, 332 Soldates, 10 022 Artilleuses, 28 Artilleuses d’Élites, 12 Soldates d’Élites.'),23688);
 assert.equal(troopsTotal('1 032 Jeunes Soldates Naines, 485 Soldates Naines, 29 Naines d’Elites.\nArrivée demain à 05h26'),1546);
 assert.equal(troopsTotal('illisible'),null);assert.equal(troopsTotal(null),null);
});
test('the target DM gives the rounded arrival sent by the site and the total',()=>{
 const line=floodDmLine({sender_pseudo:'A',pseudo:'B',location:'Dôme',arrival_at:'2026-11-26T09:12:00Z',arrival_target:'2026-11-26T09:30:00Z',troops:'10 022 Artilleuses.'});
 assert.match(line,/vers <t:1795685400:f>.*heure arrondie/);assert.doesNotMatch(line,/1795684320/);assert.match(line,/10\s022 unités au total/);
});
test('without a rounded time (chef target), the target DM keeps the exact arrival and the total, never the troop detail',()=>{
 const line=floodDmLine({sender_pseudo:'A',pseudo:'B',location:'Dôme',arrival_at:'2026-11-26T09:12:00Z',troops:'10 022 Artilleuses, 28 Artilleuses d’Élites.'});
 assert.match(line,/<t:1795684320:F>/);assert.match(line,/10\s050 unités au total/);assert.doesNotMatch(line,/Artilleuses/);
 assert.match(floodDmLine({pseudo:'B',location:'Dôme',arrival_at:'2026-11-26T09:12:00Z',troops:'illisible'}),/détail réservé/);
 assert.match(floodDmLine({pseudo:'B',location:'Dôme',arrival_at:'2026-11-26T09:12:00Z',troops:null}),/non renseignées/);
});
function setup(Cls,data){
 const replies=[];const i={guildId:'g',channelId:'c',user:{id:'u1'},deferReply:async()=>{},editReply:async p=>replies.push(p),reply:async p=>replies.push(p)};
 const o=new Cls({state:{data:{},save(){}},api:{request:async()=>data},guildId:'g',channelId:'c'});return {o,i,replies};
}
test('hunt list shows exact, rounded ("vers") and hidden times as sent by the site',async()=>{
 const {o,i,replies}=setup(Hunts,{ok:true,total:3,area:'300',page:1,pages:1,round:'aux 30 minutes supérieures',hunts:[
  {pseudo:'Exact',area:'100',arrival_at:'2026-11-26T09:12:00Z',precision:'exact'},
  {pseudo:'Proche',area:'100',arrival_at:'2026-11-26T09:30:00Z',precision:'approx'},
  {pseudo:'Loin',area:'100',arrival_at:null,precision:'hidden'}]});
 await o.all(i,1);const text=replies.at(-1).embeds[0].data.description;
 assert.match(text,/\*\*Exact\*\* · 100 cm² · <t:1795684320:t>/);assert.match(text,/\*\*Proche\*\* · 100 cm² · vers <t:1795685400:t>/);
 assert.match(text,/\*\*Loin\*\* · 100 cm² · heure masquée/);assert.match(text,/arrondies aux 30 minutes supérieures/);
});
test('flood list shows the total for others and the detail when the site sends it',async()=>{
 const {o,i,replies}=setup(Floods,{ok:true,total:2,page:1,pages:1,floods:[
  {id:'1',sender_pseudo:'A',pseudo:'B',location:'Dôme',troops:null,troops_total:'10 050',troops_known:true,arrival_at:'2026-11-26T09:30:00Z',precision:'approx'},
  {id:'2',sender_pseudo:'Moi',pseudo:'C',location:'Loge',troops:'5 Artilleuses.',troops_total:'5',troops_known:true,arrival_at:null,precision:'hidden'}]});
 await o.list(i,'all',1);const [a,b]=replies.at(-1).embeds[0].data.fields.map(f=>f.value);
 assert.match(a,/vers <t:1795685400:f>.*heure arrondie/);assert.match(a,/10 050 unités au total/);
 assert.match(b,/Arrivée : heure masquée/);assert.match(b,/Troupes : 5 Artilleuses/);
});
