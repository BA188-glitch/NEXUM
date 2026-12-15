import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Window} from 'happy-dom';
const markup=await fs.readFile('perfil-mentoria.html','utf8');
const source=(await fs.readFile('perfil-mentoria.js','utf8')).replace(/^import[^\n]+/,'const {window, document, supabase}=globalThis.fixture;');
let seq=0;
async function open(session,p=null) {
  const window=new Window({settings:{disableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
  window.document.write(markup);
  const calls=[];
  const supabase={auth:{getSession:async()=>({data:{session}})},rpc:async(name,args)=>{
    calls.push([name,args]);
    if(name==='nexum_mentor_profile_submit')p={display_name:args.p_name,bio:args.p_bio,subjects:args.p_subjects,consent_at:'now',approved_at:'now'};
    if(name==='nexum_mentor_profile_withdraw')p={...p,consent_at:null,approved_at:null};
    return {data:{profile:p}};
  }};
  globalThis.fixture={window,document:window.document,supabase};
  await import('data:text/javascript,'+encodeURIComponent(source+'\n// '+(++seq)));
  await new Promise(setImmediate);
  return {window,doc:window.document,calls};
}
try {
  const a=await open(null);
  assert.equal(a.doc.querySelector('#perfil-login').hidden,false);
  assert.equal(a.calls.length,0);
  await a.window.close();
  const b=await open({user:{id:'mentor'}});
  const $=s=>b.doc.querySelector(s);
  $('#perfil-nome').value='Mentor fictício';
  $('#perfil-bio').value='Bio fictícia para mentoria.';
  $('input[value="Física"]').checked=true;
  $('#perfil-form').requestSubmit();
  await new Promise(setImmediate);
  assert.equal(b.calls.length,1);
  $('#perfil-aceite').checked=true;
  $('#perfil-form').requestSubmit();
  await new Promise(setImmediate);
  assert.deepEqual(b.calls[1],['nexum_mentor_profile_submit',{p_name:'Mentor fictício',p_bio:'Bio fictícia para mentoria.',p_subjects:['Física'],p_consent:true}]);
  assert.equal($('#perfil-form').hidden,true);
  assert.match($('#perfil-estado').textContent,/Publicado/);
  b.window.confirm=()=>true;
  $('#perfil-retirar').click();
  await new Promise(setImmediate);
  assert.equal($('#perfil-form').hidden,false);
  assert.equal($('#perfil-aceite').checked,false);
  assert.equal($('#perfil-retirar').hidden,true);
  await b.window.close();
  console.log('Interface simulada: visitante, consentimento, publicação e retirada passaram.');
} finally{delete globalThis.fixture;}
