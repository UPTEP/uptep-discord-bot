import test from 'node:test';import assert from 'node:assert/strict';
import {PermissionFlagsBits} from 'discord.js';
import {Watch,watchMessages,diplomacyLine,banLine,warDm} from '../src/watch.js';
const A={tag:'UPTEP',name:'Un petit truc en plus'},B={tag:'LFS',name:'Les Fous'};
const releve=(version,diplomatie=[],bans=[])=>({version,exporte_a:'2026-12-03T12:08:00Z',diplomatie,bans});
const ban=(pseudo,action='banned',alliance_tag='TAG')=>({action,player_id:'1',pseudo,alliance_tag});
test('lignes de diplomatie lisibles et liées au classement',()=>{
 assert.equal(diplomacyLine({type:'pact',action:'started',a:A,b:B,name:'PNA 3 mois',description:'renouvelable'}),'🤝 **Nouveau pacte** « PNA 3 mois » : [**UPTEP**](https://s5.fourmizzz.fr/classementAlliance.php?alliance=UPTEP) ↔ [**LFS**](https://s5.fourmizzz.fr/classementAlliance.php?alliance=LFS)\n> renouvelable');
 assert.match(diplomacyLine({type:'war',action:'started',a:A,b:B,declared_by:'LFS'}),/Guerre déclarée.*LFS.*→.*UPTEP/);
 assert.match(diplomacyLine({type:'war',action:'started',a:A,b:B,declared_by:null}),/UPTEP.*↔.*LFS/);
 assert.match(diplomacyLine({type:'pact',action:'ended',a:A,b:B,name:'PNA',gone:['LFS']}),/Fin de pacte.*« PNA ».*LFS a disparu du classement/);
 assert.match(diplomacyLine({type:'pact',action:'modified',a:A,b:B,name:'Pacte Total',description:'',before_name:'PNA',before_description:''}),/Pacte modifié.* · « PNA » → « Pacte Total »$/);
 assert.match(diplomacyLine({type:'pact',action:'modified',a:A,b:B,name:'PNA',description:'fin le 01/03',before_name:'PNA',before_description:''}),/Pacte modifié.*\n> fin le 01\/03$/);
 assert.match(diplomacyLine({type:'pact',action:'started',a:{tag:'*_x_*'},b:B,name:''}),/\\\*\\_x\\_\\\*/);
});
test('la diplomatie ne pingue pas, les bans pinguent @everyone une seule fois',()=>{
 const m=watchMessages(releve('202612031208',[{type:'pact',action:'started',a:A,b:B,name:'PNA',description:''}],[ban('Toto'),ban('Titi','unbanned',null)]));
 assert.deepEqual(m.map(x=>x.nonce),['w202612031208d0','w202612031208b0']);
 assert.equal(m[0].payload.content,undefined);assert.deepEqual(m[0].payload.allowedMentions.parse,[]);
 assert.equal(m[1].payload.content,'@everyone');assert.deepEqual(m[1].payload.allowedMentions.parse,['everyone']);
 const e=m[1].payload.embeds[0].toJSON();assert.equal(e.title,'1 ban · 1 déban');assert.equal(e.timestamp,'2026-12-03T12:08:00.000Z');
 assert.equal(e.description,banLine(ban('Toto'))+'\n'+banLine(ban('Titi','unbanned',null)));
 assert.equal(banLine(ban('Ti ti')),'🚫 [**Ti ti**](https://s5.fourmizzz.fr/Membre.php?Pseudo=Ti%20ti) (TAG) a été **banni**');
 assert.match(banLine(ban('a(b)')),/Pseudo=a%28b%29\)/);
 assert.deepEqual(watchMessages(releve('202612031208')),[]);
 const many=watchMessages(releve('202612031208',[],Array.from({length:30},(_,i)=>ban('J'+i))));
 assert.equal(many.length,2);assert.equal(many[1].payload.content,undefined);assert.match(many[0].payload.embeds[0].toJSON().title,/^30 bans \(1\/2\)$/);
});
function fake(responses,{failAt=-1,perms=true,dmErrors={}}={}){
 const sent=[],requests=[],dms=[],state={data:{},save(){this.saved=JSON.parse(JSON.stringify(this.data));}};
 const channel={guildId:'1',isTextBased:()=>true,isDMBased:()=>false,isThread:()=>false,permissionsFor:()=>({has:f=>perms||f!==PermissionFlagsBits.MentionEveryone}),
  async send(p){if(sent.length===failAt){failAt=-1;throw Error('Discord indisponible');}sent.push(p);}};
 const users={fetch:async id=>({send:async p=>{const e=dmErrors[id];if(e&&e.times-->0)throw Object.assign(Error('DM'),{code:e.code});dms.push([id,p]);}})};
 const watch=new Watch({api:{request:async path=>{requests.push(path);return responses.shift();}},state,client:{user:{},channels:{fetch:async()=>channel},users},guildId:'1',channelId:'2'});
 return {watch,sent,requests,state,dms};
}
test('premier passage : part du dernier export sans rien poster',async()=>{
 const f=fake([{ok:true,suite:'202612031208',releves:[]}]);await f.watch.tick();
 assert.deepEqual(f.requests,['/veille']);assert.equal(f.sent.length,0);assert.equal(f.watch.saved.cursor,'202612031208');
});
test('poste chaque export dans l’ordre et reprend après une panne sans doublon',async()=>{
 const r1=releve('202612031301',[{type:'war',action:'started',a:A,b:B,declared_by:null}],[ban('Toto')]),r2=releve('202612031401',[],[ban('Titi')]);
 const f=fake([{ok:true,suite:'202612031401',releves:[r1,r2]},{ok:true,suite:'202612031401',releves:[r1,r2]}],{failAt:1});
 f.state.data.watch={'watch:1:2':{cursor:'202612031208',sent:0}};
 await assert.rejects(f.watch.tick(),/Discord indisponible/);
 assert.equal(f.sent.length,1);assert.deepEqual(f.watch.saved,{cursor:'202612031208',version:'202612031301',sent:1});
 await f.watch.tick();
 assert.deepEqual(f.requests,['/veille?apres=202612031208','/veille?apres=202612031208']);
 assert.deepEqual(f.sent.map(p=>p.nonce),['w202612031301d0','w202612031301b0','w202612031401b0']);
 assert.deepEqual(f.watch.saved,{cursor:'202612031401',sent:0});
});
test('relevé sans changement : avance le curseur sans ouvrir le salon',async()=>{
 const f=fake([{ok:true,suite:'202612031301',releves:[releve('202612031301')]}]);f.state.data.watch={'watch:1:2':{cursor:'202612031208',sent:0}};
 await f.watch.tick();assert.equal(f.sent.length,0);assert.deepEqual(f.watch.saved,{cursor:'202612031301',sent:0});
});
const war={type:'war',action:'started',a:{tag:'ABC',name:'Les Abc'},b:{tag:'UPTEP',name:''},declared_by:'ABC',uptep:true};
test('guerre contre UPTEP : message @everyone à part, la diplomatie reste sans ping',()=>{
 const m=watchMessages(releve('202612031301',[war,{type:'pact',action:'started',a:A,b:B,name:'PNA',description:''}]));
 assert.deepEqual(m.map(x=>x.nonce),['w202612031301a0','w202612031301d0']);
 assert.equal(m[0].payload.content,'@everyone');assert.deepEqual(m[0].payload.allowedMentions.parse,['everyone']);
 const e=m[0].payload.embeds[0].toJSON();assert.equal(e.title,'🚨 Guerre contre UPTEP');assert.match(e.description,/ABC.*→.*UPTEP/);
 assert.doesNotMatch(m[1].payload.embeds[0].toJSON().description,/ABC/);assert.equal(m[1].payload.content,undefined);
 const dm=warDm(releve('202612031301',[war]),'42').embeds[0].toJSON();assert.match(dm.description,/ABC.*→.*UPTEP[\s\S]*<t:1796299680:f>\. Détails dans <#42>\./);
});
test('guerre contre UPTEP : un MP par membre, une seule fois, MP fermés ignorés et erreurs passagères réessayées',async()=>{
 const membres=[{discord_id:'11',pseudo:'Ajar'},{discord_id:'12',pseudo:'Ferme'},{discord_id:'13',pseudo:'Lent'}];
 const r=releve('202612031301',[war]);r.membres=membres;
 const f=fake([{ok:true,suite:'202612031301',releves:[r]},{ok:true,suite:'202612031301',releves:[]},{ok:true,suite:'202612031301',releves:[]}],{dmErrors:{'12':{code:50007,times:9},'13':{code:500,times:1}}});
 f.state.data.watch={'watch:1:2':{cursor:'202612031208',sent:0}};
 const log=console.error;const errors=[];console.error=m=>errors.push(m);
 try{await f.watch.tick();await f.watch.tick();await f.watch.tick();}finally{console.error=log;}
 assert.deepEqual(f.sent.map(p=>p.nonce),['w202612031301a0']);
 assert.deepEqual(f.dms.map(d=>d[0]),['11','13']);assert.match(f.dms[0][1].embeds[0].title,/Guerre contre UPTEP/);
 assert.deepEqual(Object.values(f.state.data.watchDms).map(d=>[d.discord,d.done]),[['11',true],['12',true],['13',true]]);
 assert.equal(errors.length,1);assert.match(errors[0],/Ferme \(50007\)/);
});
test('une reprise après coupure ne renvoie pas les MP déjà partis',async()=>{
 const r=releve('202612031301',[war]);r.membres=[{discord_id:'11',pseudo:'Ajar'}];
 const f=fake([{ok:true,suite:'202612031301',releves:[r]},{ok:true,suite:'202612031301',releves:[r]}],{failAt:0});
 f.state.data.watch={'watch:1:2':{cursor:'202612031208',sent:0}};
 await assert.rejects(f.watch.tick(),/Discord indisponible/);assert.equal(f.dms.length,0);
 await f.watch.tick();assert.equal(f.dms.length,1);assert.equal(f.sent.length,1);
});
