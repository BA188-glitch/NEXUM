import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import './test-mentorias.mjs';
import { PGlite } from '@electric-sql/pglite';

const db=new PGlite();
const [mentor,student,unconfirmed]=[1,2,3].map(n=>'20000000-0000-4000-8000-00000000000'+n);
const q=(s,p=[])=>db.query(s,p);
const one=async(s,p)=>(await q(s,p)).rows[0]?.data;
const as=async(role,id,fn)=>{
  await db.exec('set role '+role);
  try {await q("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);return await fn();}
  finally {await db.exec('reset role');}
};
const submit=(name='Mentor fictício',consent=true,topics=['Matemática','Física','Programação'])=>
  q('select public.nexum_mentor_profile_submit($1,$2,$3,$4)',[name,'Bio de teste para mentoria.',topics,consent]);
const portal=()=>one('select public.nexum_mentor_profile_portal() as data');
const catalog=()=>as('anon',null,()=>one('select public.nexum_mentor_catalog() as data'));
let total=0;
async function test(name,fn){await fn();total++;console.log('OK: '+name);}
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  for(const id of [mentor,student,unconfirmed]){
    await q('insert into auth.users values ($1,$2,case when $3 then now() end)',[id,id+'@example.invalid',id!==unconfirmed]);
  }
  await db.exec(await fs.readFile('supabase-mentorias.sql','utf8'));
  const migration=await fs.readFile('supabase-perfis-mentoria.sql','utf8');
  await db.exec(migration);await db.exec(migration);
  await test('sem e-mail confirmado não publica',async()=>{
    await as('anon',null,()=>assert.rejects(()=>submit(),{code:'42501'}));
    await as('authenticated',unconfirmed,()=>assert.rejects(()=>submit(),{code:'42501'}));
  });
  await test('confirmar e-mail sem aceite não publica',async()=>{
    await as('authenticated',mentor,async()=>{
      assert.equal((await portal()).profile,null);
      await assert.rejects(()=>submit(undefined,false),/Autorize/);
      await assert.rejects(()=>submit(undefined,true,['Inválida']),/Confira/);
      await assert.rejects(()=>submit(undefined,true,['Física','Física']),/Confira/);
    });
    assert.deepEqual(await catalog(),[]);
  });
  await test('aceite válido publica imediatamente e habilita horários',async()=>{
    await as('authenticated',mentor,async()=>{
      await submit();
      const {profile}=await portal();
      assert.ok(profile.approved_at&&profile.consent_at);
      assert.equal(profile.approved_at,profile.consent_at);
      const when=(await q("select date_trunc('hour',now())+interval '24 hours' as t")).rows[0].t;
      await q('select public.nexum_agenda_offer($1)',[when]);
    });
    const [profile]=await catalog();
    assert.equal(profile.display_name,'Mentor fictício');
    assert.equal(profile.slots.length,1);
    assert.deepEqual(Object.keys(profile).sort(),['bio','display_name','id','photo_path','slots','subjects'].sort());
  });
  await test('outra conta não edita nem tira o perfil de ninguém',async()=>{
    await as('authenticated',student,async()=>{
      assert.equal((await portal()).profile,null);
      await q('select public.nexum_mentor_profile_withdraw()');
      await assert.rejects(()=>q('update public.nexum_mentor_profiles set approved_at=null'),{code:'42501'});
    });
    assert.equal((await catalog()).length,1);
  });
  await test('retirar e republicar não reabre horários anteriores',async()=>{
    await as('authenticated',mentor,async()=>{
      await q('select public.nexum_mentor_profile_withdraw()');
      assert.equal((await portal()).profile.approved_at,null);
    });
    assert.deepEqual(await catalog(),[]);
    await as('authenticated',mentor,()=>submit('Perfil republicado'));
    assert.equal((await catalog())[0].slots.length,0);
  });
  console.log(total+' verificações da publicação automática passaram.');
} finally {await db.close();}
