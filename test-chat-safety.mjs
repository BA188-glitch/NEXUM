import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = process.env.NEXUM_TEST_REPO || process.cwd();
const { PGlite } = process.env.NEXUM_PGLITE_ENTRY
  ? await import(pathToFileURL(process.env.NEXUM_PGLITE_ENTRY).href)
  : await import('@electric-sql/pglite');
const db = new PGlite();
const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const unconfirmed = '00000000-0000-4000-8000-000000000004';
const sql = (source, params = []) => db.query(source, params);
let count = 0;
async function as(role, id, fn) {
  await db.exec('set role ' + role);
  try {
    await sql("select set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
    return await fn();
  } finally { await db.exec('reset role'); }
}
async function check(label, fn) {
  await fn();
  console.log('OK: ' + label);
  ++count;
}
const rejects = (fn, code = '42501') => assert.rejects(fn, error => error.code === code);
const request = email => sql('select public.nexum_request_chat($1)', [email]);
const list = () => sql('select id, consent_state from public.nexum_conversations order by id');
const messages = id => sql('select body from public.nexum_messages where conversation_id = $1', [id]);
const send = (id, sender, body) => sql('insert into public.nexum_messages (conversation_id,sender_id,body) values ($1,$2,$3)', [id,sender,body]);
const respond = (id, accept) => sql('select public.nexum_respond_chat($1,$2)', [id,accept]);
const block = id => sql('select public.nexum_block_chat($1)', [id]);
const report = id => sql("select public.nexum_report_chat($1,'outro')", [id]);
try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (
      id uuid primary key, email text not null unique, email_confirmed_at timestamptz,
      raw_user_meta_data jsonb default '{}'::jsonb
    );
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
  `);
  for (const [id, email, confirmed, name] of [
    [a, 'a@example.invalid', true, 'Pessoa A'], [b, 'b@example.invalid', true, 'Pessoa B'],
    [outsider, 'c@example.invalid', true, 'Pessoa C'], [unconfirmed, 'd@example.invalid', false, 'Pessoa D']
  ]) {
    await sql("insert into auth.users values ($1,$2,case when $3 then now() else null end,jsonb_build_object('nome',$4::text))",
      [id,email,confirmed,name]);
  }
  for (const file of ['supabase-chat.sql','supabase-chat-safety.sql']) {
    await db.exec(await fs.readFile(path.join(repo,file),'utf8'));
  }
  let conversation;
  await check('visitante não pode listar, ler ou pedir convite', () => as('anon', null, async () => {
    await rejects(list);
    await rejects(() => sql('select body from public.nexum_messages'));
    await rejects(() => request('b@example.invalid'));
  }));
  await check('conta não confirmada não envia convites', () => as('authenticated', unconfirmed, () =>
    rejects(() => request('b@example.invalid'))));
  await check('remetente não vê o convite pendente; destinatário pode encontrá-lo', async () => {
    await as('authenticated', a, async () => {
      await request('b@example.invalid');
      assert.equal((await list()).rows.length,0);
      assert.equal((await sql('select * from public.nexum_chat_invites()')).rows.length,0);
    });
    await as('authenticated', b, async () => {
      const [row] = (await list()).rows;
      conversation = row.id;
      assert.equal(row.consent_state,'pending');
      assert.deepEqual((await sql('select * from public.nexum_chat_invites()')).rows,
        [{conversation_id:conversation,sender_label:'Pessoa A'}]);
    });
  });
  await check('convite pendente não permite mensagens nem aceite pelo remetente', async () => {
    await as('authenticated', a, async () => {
      await rejects(() => send(conversation,a,'Teste local'));
      await rejects(() => respond(conversation,true));
    });
    await as('authenticated', b, () => rejects(() => send(conversation,b,'Teste local')));
  });
  await check('aceite libera envio e leitura para os dois participantes', async () => {
    await as('authenticated', b, () => respond(conversation,true));
    await as('authenticated', a, async () => {
      assert.equal((await list()).rows[0].consent_state,'active');
      await send(conversation,a,'Oi, teste local.');
    });
    await as('authenticated', b, async () => {
      assert.deepEqual((await messages(conversation)).rows,[{body:'Oi, teste local.'}]);
      await send(conversation,b,'Recebido.');
    });
  });
  await check('terceira conta não lista, lê, envia, bloqueia nem denuncia por outros', () => as('authenticated', outsider, async () => {
    assert.deepEqual((await list()).rows,[]);
    assert.deepEqual((await messages(conversation)).rows,[]);
    await rejects(() => send(conversation,outsider,'Teste local'));
    await rejects(() => block(conversation));
    await rejects(() => report(conversation));
  }));
  await check('participante só envia no próprio nome e não usa a abertura antiga', () => as('authenticated', a, async () => {
    await rejects(() => send(conversation,b,'Teste local'));
    await rejects(() => sql('select public.nexum_start_conversation($1)', ['c@example.invalid']));
  }));
  await check('bloqueio mantém histórico e impede novos envios dos dois', async () => {
    await as('authenticated', b, () => block(conversation));
    for (const id of [a,b]) await as('authenticated', id, async () => {
      assert.equal((await list()).rows[0].consent_state,'blocked');
      assert.equal((await messages(conversation)).rows.length,2);
      await rejects(() => send(conversation,id,'Teste local'));
    });
    await as('authenticated', a, () => request('b@example.invalid'));
  });
  await check('denúncia privada e única, sem copiar mensagens', async () => {
    await as('authenticated', b, async () => {
      await report(conversation);
      await report(conversation);
      await rejects(() => sql('select * from public.nexum_chat_reports'));
    });
    const rows=(await sql('select reporter_id,reported_id,reason from public.nexum_chat_reports')).rows;
    assert.deepEqual(rows,[{reporter_id:b,reported_id:a,reason:'outro'}]);
  });
  await check('recusa não abre chat, e novos convites não reabrem a mesma dupla', async () => {
    await as('authenticated', a, () => request('c@example.invalid'));
    const rec = await as('authenticated', outsider, async () => {
      const [row]=(await list()).rows;
      await respond(row.id,false);
      return row.id;
    });
    await as('authenticated', a, () => request('c@example.invalid'));
    await as('authenticated', outsider, async () => {
      assert.deepEqual((await list()).rows,[]);
      await rejects(() => send(rec,outsider,'Teste local'));
    });
  });
  await check('bloqueio de convite pendente não torna a conversa visível ao remetente', async () => {
    await as('authenticated', b, () => request('c@example.invalid'));
    await as('authenticated', outsider, async () => {
      const [row]=(await list()).rows;
      await block(row.id);
    });
    await as('authenticated', b, async () => {
      assert.equal((await list()).rows.length,1);
      assert.equal((await list()).rows[0].id,conversation);
    });
  });
  await check('limite de cinco convites por hora, inclusive para endereços indisponíveis', async () => {
    await as('authenticated', a, async () => {
      await request('unavailable@example.invalid');
      await assert.rejects(() => request('another-unavailable@example.invalid'), /Limite de convites/);
    });
  });
  console.log(count + ' verificações em um banco temporário.');
} finally { await db.close(); }
