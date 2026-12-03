import {EmbedBuilder,PermissionFlagsBits} from 'discord.js';
import {escape as esc,short} from './domain.js';
// Diplomacy and ban changes between Fourmizzz exports, posted in a watch channel.
// Diplomacy never pings; ban messages ping @everyone.
const GAME='https://s5.fourmizzz.fr/';
const LINES=25;
// encodeURIComponent keeps ( ) and ' which would end a Markdown link early.
const url=v=>encodeURIComponent(v).replace(/[()'!*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const alliance=a=>`[**${esc(a.tag)}**](${GAME}classementAlliance.php?alliance=${url(a.tag)})`;
const player=b=>`[**${esc(b.pseudo)}**](${GAME}Membre.php?Pseudo=${url(b.pseudo)})`+(b.alliance_tag?` (${esc(b.alliance_tag)})`:'');
const quoted=text=>text?` « ${esc(short(text,80))} »`:'';
const note=text=>text?`\n> ${esc(short(text,180))}`:'';
export function diplomacyLine(e){
 const pair=`${alliance(e.a)} ↔ ${alliance(e.b)}`;
 if(e.type==='war'){
  if(e.action==='started'){const from=e.declared_by&&e.declared_by.toLowerCase()===e.b.tag.toLowerCase()?[e.b,e.a]:[e.a,e.b];return `⚔️ **Guerre déclarée** : `+(e.declared_by?`${alliance(from[0])} → ${alliance(from[1])}`:pair);}
  if(e.action==='ended')return `🏳️ **Fin de guerre** : ${pair}`+gone(e);
  return `⚔️ **Guerre modifiée** : ${pair}`;
 }
 if(e.action==='started')return `🤝 **Nouveau pacte**${quoted(e.name)} : ${pair}`+note(e.description);
 if(e.action==='ended')return `💔 **Fin de pacte**${quoted(e.name)} : ${pair}`+gone(e);
 const renamed=(e.before_name??'')!==(e.name??'');
 return `✏️ **Pacte modifié** : ${pair}`+(renamed?` ·${quoted(e.before_name)||' sans nom'} → ${quoted(e.name).trim()||'sans nom'}`:'')+((e.before_description??'')!==(e.description??'')?note(e.description||'Description retirée'):'');
}
function gone(e){return e.gone?.length?` · ${e.gone.map(esc).join(' et ')} ${e.gone.length>1?'ont':'a'} disparu du classement`:'';}
export const banLine=b=>b.action==='banned'?`🚫 ${player(b)} a été **banni**`:`✅ ${player(b)} a été **débanni**`;
const chunks=(lines)=>{const out=[];let cur=[],size=0;for(const l of lines){if(cur.length&&(cur.length>=LINES||size+l.length+1>3900)){out.push(cur);cur=[];size=0;}cur.push(l);size+=l.length+1;}if(cur.length)out.push(cur);return out;};
/** Messages for one export, in order. Each gets a stable nonce so a retry is not posted twice. */
export function watchMessages(r){
 const at=new Date(r.exporte_a);const msgs=[];
 const build=(kind,lines,title,color,ping)=>chunks(lines).forEach((part,i,all)=>msgs.push({nonce:`w${r.version}${kind}${i}`,payload:{...(ping&&i===0?{content:'@everyone'}:{}),embeds:[new EmbedBuilder().setColor(color).setTitle(title+(all.length>1?` (${i+1}/${all.length})`:'')).setDescription(part.join('\n')).setFooter({text:'Export Fourmizzz s5 · UPTEP_WATCH_V1'}).setTimestamp(at)],allowedMentions:{parse:ping&&i===0?['everyone']:[]}}}));
 if(r.diplomatie?.length)build('d',r.diplomatie.map(diplomacyLine),'🕊️ Diplomatie',0x3f7f9f,false);
 if(r.bans?.length){const n=r.bans.filter(b=>b.action==='banned').length,u=r.bans.length-n;build('b',r.bans.map(banLine),[n?`${n} ban${n>1?'s':''}`:'',u?`${u} déban${u>1?'s':''}`:''].filter(Boolean).join(' · ').replace(/^./,c=>c.toUpperCase()),n?0xb3412e:0x4f8a4a,true);}
 return msgs;
}
export class Watch{
 constructor({api,state,client,guildId,channelId}){Object.assign(this,{api,state,client,guildId,channelId});this.running=false;this.key='watch:'+guildId+':'+channelId;}
 get saved(){return this.state.data.watch?.[this.key]??null;}
 save(value){(this.state.data.watch??={})[this.key]=value;this.state.save();}
 async channel(){
  const c=await this.client.channels.fetch(this.channelId);
  if(!c||c.guildId!==this.guildId||!c.isTextBased()||c.isDMBased()||c.isThread())throw Error('Salon de veille invalide');
  const perms=c.permissionsFor(this.client.user);
  if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw Error('Permissions requises dans le salon de veille : voir, envoyer et intégrer des liens');
  if(!perms.has(PermissionFlagsBits.MentionEveryone)&&!this.warned){this.warned=true;console.error('Veille : permission « Mentionner @everyone » absente, les bans seront postés sans ping.');}
  return c;
 }
 /** Posts every export after the saved cursor. A new channel starts at the latest export. */
 async tick(){
  if(!this.channelId||this.running)return;this.running=true;
  try{
   const saved=this.saved;
   if(!saved){const r=await this.api.request('/veille');if(r.suite)this.save({cursor:r.suite,sent:0});return;}
   const r=await this.api.request('/veille?'+new URLSearchParams({apres:saved.cursor}));
   if(!r.releves.length){if(r.suite&&r.suite!==saved.cursor)this.save({cursor:r.suite,sent:0});return;}
   let c=null;
   for(const releve of r.releves){
    const msgs=watchMessages(releve);const skip=saved.version===releve.version?saved.sent:0;
    for(let i=skip;i<msgs.length;i++){c??=await this.channel();await c.send({...msgs[i].payload,nonce:msgs[i].nonce,enforceNonce:true});this.save({cursor:saved.cursor,version:releve.version,sent:i+1});}
    saved.cursor=releve.version;delete saved.version;saved.sent=0;this.save({cursor:releve.version,sent:0});
   }
  }finally{this.running=false;}
 }
}
