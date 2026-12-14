import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = process.env.NEXUM_TEST_REPO || process.cwd();
const { PGlite } = process.env.NEXUM_PGLITE_ENTRY
  ? await import(pathToFileURL(process.env.NEXUM_PGLITE_ENTRY).href)
  : await import('@electric-sql/pglite');
const db = new PGlite();
const mentor = '00000000-0000-4000-8000-000000000001';
const student = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const hiddenMentor = '00000000-0000-4000-8000-000000000004';
const unconfirmed = '00000000-0000-4000-8000-000000000005';
const sql = (source, params = []) => db.query(source, params);
let passed = 0;
async function check(label, run) { await run(); ++passed; console.log('OK: ' + label); }
async function as(role, id, run) {
  await db.exec('set role ' + role);
  try {
    await sql("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
    return await run();
  } finally { await db.exec('reset role'); }
}
const row = async (s,p=[]) => (await sql(s,p)).rows[0];
const catalog = async (subject=null,date=null) =>
  (await row('select public.nexum_mentor_catalog($1,$2) as data',[subject,date])).data;
const mine = async () => (await row('select public.nexum_agenda_mine() as data')).data;
const offer = start => sql('select public.nexum_agenda_offer($1)',[start]);
const request = (slot,subject='Matemática') => sql('select public.nexum_agenda_request($1,$2)',[slot,subject]);
const decide = (id,action,meet=null) => sql('select public.nexum_agenda_decide($1,$2,$3)',[id,action,meet]);
const withdraw = id => sql('select public.nexum_agenda_withdraw($1)',[id]);
const no = fn => assert.rejects(fn,error=>error.code==='42501');

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key,email text not null,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated;
  `);
  for (const [id, confirmed] of [[mentor,true],[student,true],[outsider,true],[hiddenMentor,true],[unconfirmed,false]]) {
    await sql('insert into auth.users values ($1,$2,case when $3 then now() end)',[id,id+'@example.invalid',confirmed]);
  }
  await db.exec(await fs.readFile(path.join(repo,'supabase-mentorias.sql'),'utf8'));
  await sql("insert into public.nexum_mentor_profiles(mentor_id,display_name,bio,subjects,publication_consent_at,approved_at) values ($1,'Mentor demonstração','Perfil sintético para a demonstração.',array['Matemática','Física'],now(),now()),($2,'Privado','Perfil sem aprovação para publicação.',array['Matemática'],null,null)",[mentor,hiddenMentor]);
  const start = (await row("select date_trunc('hour',now())+interval '24 hours' as start")).start;
  const start2 = (await row("select date_trunc('hour',now())+interval '24 hours 30 minutes' as start")).start;
  let slot, booking;
  await check('catálogo público mostra apenas perfil autorizado, sem e-mail ou ID de conta', () => as('anon',null,async () => {
    const results=await catalog();
    assert.equal(results.length,1);
    assert.equal(results[0].display_name,'Mentor demonstração');
    assert.deepEqual(Object.keys(results[0]).sort(),['bio','display_name','id','photo_path','slots','subjects'].sort());
    assert.equal((await catalog('Programação')).length,0);
    await no(()=>sql('select * from public.nexum_mentor_profiles'));
    await no(mine);
  }));
  await check('só o mentor aprovado oferece horários válidos', async () => {
    await as('authenticated',student,()=>no(()=>offer(start)));
    await as('authenticated',hiddenMentor,()=>no(()=>offer(start)));
    await as('authenticated',mentor,async()=>{
      await offer(start); await offer(start); await offer(start2);
      assert.equal((await mine()).open_slots.length,2);
      await assert.rejects(()=>offer('2000-01-01T12:00:00Z'),/horário futuro/);
    });
  });
  await check('filtro de horário retorna horários em Brasília e respeita a matéria',() => as('anon',null,async()=>{
    const day=(await row("select (($1::timestamptz at time zone 'America/Sao_Paulo')::date)::text as day",[start])).day;
    const entries=await catalog('Matemática',day);
    assert.ok(entries[0].slots.length>=1);
    slot=entries[0].slots[0].id;
    assert.equal((await catalog('Redação',day)).length,0);
  }));
  await check('visitante, conta não confirmada e o próprio mentor não fazem pedido para o perfil',async()=>{
    await as('anon',null,()=>no(()=>request(slot)));
    await as('authenticated',unconfirmed,()=>no(()=>request(slot)));
    await as('authenticated',mentor,()=>assert.rejects(()=>request(slot),/indisponível/));
  });
  await check('pedido válida a matéria, reserva o horário e impede dupla reserva',async()=>{
    await as('authenticated',student,async()=>{
      await assert.rejects(()=>request(slot,'Inglês'),/indisponível/);
      await request(slot);
      const [first]=(await mine()).bookings;booking=first.id;
      assert.equal(first.status,'pending');assert.equal(first.meet_url,null);
    });
    await as('authenticated',outsider,async()=>{
      await assert.rejects(()=>request(slot),/indisponível/);
      assert.equal((await mine()).bookings.length,0);
      await no(()=>decide(booking,'cancel'));
      await no(()=>sql('select * from public.nexum_bookings'));
    });
    await as('authenticated',mentor,()=>assert.rejects(()=>withdraw(slot),/pedido vinculado/));
  });
  await check('somente o mentor decide; link externo é rejeitado',async()=>{
    await as('authenticated',student,()=>no(()=>decide(booking,'confirm','https://meet.google.com/abc-defg-hij')));
    await as('authenticated',mentor,async()=>{
      await assert.rejects(()=>decide(booking,'confirm','https://example.invalid/reuniao'),/Google Meet/);
      await decide(booking,'confirm','https://meet.google.com/abc-defg-hij');
      const [first]=(await mine()).bookings;
      assert.equal(first.status,'confirmed'); assert.equal(first.is_mentor,true);
    });
    await as('authenticated',student,async()=>{
      const [first]=(await mine()).bookings;
      assert.equal(first.status,'confirmed');
      assert.equal(first.is_mentor,false);
      assert.equal(first.meet_url,'https://meet.google.com/abc-defg-hij');
    });
    await as('authenticated',outsider,async()=>assert.equal((await mine()).bookings.length,0));
  });
  await check('cancelamento remove o link privado e torna o horário disponível',async()=>{
    await as('authenticated',student,async()=>{
      await decide(booking,'cancel');
      const [first]=(await mine()).bookings;
      assert.equal(first.status,'cancelled');assert.equal(first.meet_url,null);
    });
    await as('anon',null,async()=>assert.ok((await catalog())[0].slots.some(e=>e.id===slot)));
  });
  await check('recusa libera o horário e só o dono pode retirá-lo',async()=>{
    await as('authenticated',outsider,async()=>{
      await request(slot);
      [booking]=(await mine()).bookings.map(e=>e.id);
      await no(()=>withdraw(slot));
    });
    await as('authenticated',mentor,async()=>{
      await decide(booking,'decline');
      await withdraw(slot);
    });
    await as('anon',null,async()=>assert.ok(!(await catalog())[0].slots.some(e=>e.id===slot)));
  });
  console.log(passed + ' verificações de agenda em ambiente PostgreSQL temporário.');
} finally { await db.close(); }
