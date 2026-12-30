// Runs inside the audit page. It checks every seal again with the browser's own crypto, without a network.
// It does the same as verifyTurns() in record.js, on the signed text that travels inside the page.
export const SEAL_JS = `
(()=>{const box=document.getElementById('proof');if(!box)return;
const D=JSON.parse(box.textContent),el=id=>document.getElementById(id),dots=[...document.querySelectorAll('#seals i')],say=el('sealsay'),field=el('sealwords');
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),utf=s=>new TextEncoder().encode(s);
const hex=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',utf(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;let round=0;
const key=pem=>crypto.subtle.importKey('spki',bytes(pem.replace(/-----[^-]+-----|\\s/g,'')),{name:'Ed25519'},false,['verify']);
async function check(changed,slow){
const mine=++round,problems=[],seen=new Map();let unsealed=0,sentences=0;
dots.forEach(d=>d.className='');say.className='';say.textContent='Checking …';
let keys;try{keys={};for(const[name,pem]of Object.entries(D.keys))keys[name]=await key(pem)}catch{say.textContent='This browser cannot check this kind of seal. A current Chrome, Safari or Firefox can. Or run: node bin/whosaidgo.js check --from history.json';return}
const list=D.turns.map(t=>{let e=null;try{e=JSON.parse(t.text)}catch{}return{...t,e}});
unsealed=list.filter(t=>!t.e&&!t.seal).length;
for(const t of list.filter(t=>t.e||t.seal).sort((a,b)=>(a.e?.n??0)-(b.e?.n??0))){
let{text,shown,e}=t;
if(changed!==null&&e&&e.id===D.pick&&e.kind==='said'&&changed!==e.words){text=JSON.stringify({...e,words:changed});shown=changed;e=JSON.parse(text)}
const who=e?.kind==='said'?D.person:'judge';let ok=false;
try{ok=e.by===who&&await crypto.subtle.verify({name:'Ed25519'},keys[who],bytes(t.seal),utf(text))}catch{}
if(ok&&e.kind==='said'){const seenWords=document.querySelector('[data-said="'+e.id+'"]');ok=e.words===shown&&seenWords?.textContent===e.words;sentences++}
if(mine!==round)return;
if(e&&seen.has(e.n))problems.push('Entry '+e.n+' appears twice.');
if(e)seen.set(e.n,{e,ok,hash:await hex(text)});
if(!ok)problems.push('Entry '+(e?.n??'?')+' does not fit its seal any more.');
const dot=dots[(e?.n??0)-1];if(dot)dot.className=ok?'ok':'broken';
if(slow&&!calm)await new Promise(r=>setTimeout(r,28))}
let prev='';for(let n=1;n<=D.head.n;n++){const x=seen.get(n);
if(!x){problems.push('Entry '+n+' is missing.');prev=null;continue}
if(prev!==null&&x.e.prev!==prev)problems.push('Entry '+n+' still points to the old entry '+(n-1)+'.');prev=x.hash}
if(seen.size!==D.head.n||prev!==D.head.hash)problems.push('The last entry is not the one the record names.');
if(mine!==round)return;
say.textContent='';
const line=(tag,text)=>{const x=document.createElement(tag);x.textContent=text;say.append(x)};
if(problems.length){say.className='broken';line('strong',problems[0]);line('p',problems.slice(1).join(' ')+' With a record like this, the rules allow nothing until a person has looked.')}
else{say.className='ok';line('strong','All '+seen.size+' seals fit.');line('p','The signed sequence matches the keys and last entry supplied with this file. The '+sentences+' sentences shown under '+D.person+"'s name are the signed ones."+(unsealed?' '+unsealed+' message without a seal is not counted.':''));
line('small','Checked by your own browser just now.')}
el('tamper').hidden=false;field.classList.toggle('changed',changed!==null&&changed!==D.words);el('restore').hidden=changed===null||changed===D.words}
el('sealcheck').onclick=()=>{field.value=D.words;check(null,true)};
el('change').onclick=()=>{field.value=D.other;check(D.other,true)};
el('restore').onclick=()=>{field.value=D.words;check(D.words,true)};
field.oninput=()=>check(field.value,false);
})();
`;

// What the check needs: the signed texts, their seals, the public keys and the last entry. "<" is escaped, so no text can end the script tag.
export function proofJson({ keys, head, turns }, person, sentences) {
  const pick = sentences.find((s) => /\$\d/.test(s.words)) ?? sentences[0];
  const other = /\$\d/.test(pick?.words) ? pick.words.replace(/\$\d/, (x) => (x === '$9' ? '$8' : '$9')) : `${pick?.words} Or not.`;
  return JSON.stringify({ person, keys, head, pick: pick?.id, words: pick?.words, other, turns: turns.map(({ text, seal, shown }) => ({ text, seal, shown })) }).replaceAll('<', '\\u003c');
}
