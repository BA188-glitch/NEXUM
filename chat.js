import { supabase } from './supabase-client.js';

const $ = (id) => document.getElementById(id);
let user = null;
let active = null;
let channel = null;
let selection = 0;
let syncing = false;
let refreshPending = false;
const status = (message) => { $('status').textContent = message; };
const fail = (error) => status(error?.message || 'Não foi possível concluir. Tente novamente.');

function renderMessage(message) {
  const bubble = document.createElement('article');
  bubble.className = `bubble${message.sender_id === user.id ? ' mine' : ''}`;
  // Nunca interpretar mensagens recebidas como HTML.
  const pieces = message.body.split(/(https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\?[^\s]*)?)/gi);
  for (const piece of pieces) {
    if (/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\?[^\s]*)?$/i.test(piece)) {
      const link = document.createElement('a');
      link.href = piece; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.className = 'meet-link'; link.textContent = 'Entrar no Google Meet ↗';
      bubble.append(link);
    } else bubble.append(document.createTextNode(piece));
  }
  const time = document.createElement('small');
  time.textContent = `${message.sender_id === user.id ? 'Você' : 'Participante'} · ${new Date(message.created_at).toLocaleString('pt-BR')}`;
  bubble.append(time);
  return bubble;
}

async function loadMessages(id, token) {
  const { data, error } = await supabase.from('nexum_messages').select('id,sender_id,body,created_at')
    .eq('conversation_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
  if (token !== selection || active !== id) return;
  if (error) throw error;
  $('messages').replaceChildren(...data.reverse().map(renderMessage));
  if (!data.length) $('messages').textContent = 'Ainda não há mensagens. Diga olá!';
  $('messages').scrollTop = $('messages').scrollHeight;
}

async function refreshMessages() {
  if (syncing) { refreshPending = true; return; }
  syncing = true;
  try {
    do {
      refreshPending = false;
      if (active && user) await loadMessages(active, selection);
    } while (refreshPending);
  } catch (error) { fail(error); }
  finally { syncing = false; }
}

async function openConversation(id, label) {
  const token = ++selection;
  active = id;
  if (channel) await supabase.removeChannel(channel);
  if (token !== selection) return;
  $('conversation-title').textContent = label;
  $('conversation-detail').textContent = 'Mensagens visíveis somente para os dois participantes. Exibindo as últimas 100.';
  $('message').disabled = false;
  $('send').disabled = false;
  channel = supabase.channel(`conversation:${id}:${token}`).on('postgres_changes', {
    event: 'INSERT', schema: 'public', table: 'nexum_messages', filter: `conversation_id=eq.${id}`
  }, () => { void refreshMessages(); }).subscribe((state) => {
    if (token !== selection) return;
    if (state === 'SUBSCRIBED') { status('Conversa conectada.'); void refreshMessages(); }
    if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') status('Tempo real desconectado. Reabra a conversa para tentar novamente.');
  });
  document.querySelectorAll('#conversation-list button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.id === id)));
  await refreshMessages();
}

async function loadConversations() {
  const { data, error } = await supabase.from('nexum_conversations').select('id,created_at').order('created_at', { ascending: false });
  if (error) throw error;
  const buttons = data.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.id = item.id;
    const label = `Conversa ${data.length - index} · ${new Date(item.created_at).toLocaleDateString('pt-BR')}`;
    button.textContent = label;
    button.setAttribute('aria-pressed', String(item.id === active));
    button.addEventListener('click', () => { void openConversation(item.id, label).catch(fail); });
    return button;
  });
  $('conversation-list').replaceChildren(...buttons);
  if (!data.length) $('conversation-list').textContent = 'Nenhuma conversa iniciada.';
}

async function showSession(session) {
  user = session?.user ?? null;
  $('auth-panel').hidden = !!user;
  $('chat-panel').hidden = !user;
  if (!user) {
    ++selection; active = null;
    if (channel) { await supabase.removeChannel(channel); channel = null; }
    $('messages').replaceChildren(); $('conversation-list').replaceChildren();
    $('message-form').reset(); $('message').disabled = true; $('send').disabled = true;
    $('conversation-title').textContent = 'Escolha uma conversa';
    status('Entre ou crie uma conta para começar.');
    return;
  }
  $('account-email').textContent = user.email;
  status('Conta conectada. Inicie ou escolha uma conversa.');
  await loadConversations();
}

$('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault(); $('sign-in').disabled = true;
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    if (error) throw error;
    $('password').value = '';
  } catch (error) { fail(error); }
  finally { $('sign-in').disabled = false; }
});
$('sign-up').addEventListener('click', async () => {
  if (!$('auth-form').reportValidity()) return;
  $('sign-up').disabled = true;
  try {
    const { data, error } = await supabase.auth.signUp({ email: $('email').value.trim(), password: $('password').value });
    if (error) throw error;
    $('password').value = '';
    status(data.session ? 'Conta conectada.' : 'Confira seu e-mail para confirmar o cadastro. Depois volte e entre.');
  } catch (error) { fail(error); }
  finally { $('sign-up').disabled = false; }
});
$('sign-out').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut(); if (error) fail(error);
});
$('new-conversation').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  try {
    const { data, error } = await supabase.rpc('nexum_start_conversation', { recipient_email: $('recipient').value.trim() });
    if (error) throw error;
    await loadConversations();
    await openConversation(data, 'Conversa da mentoria');
  } catch (error) { fail(error); }
  finally { button.disabled = false; }
});
$('message-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = $('message').value.trim();
  if (!body || !active || !user) return;
  const id = active; const original = $('message').value;
  $('send').disabled = true;
  try {
    const { error } = await supabase.from('nexum_messages').insert({ conversation_id: id, sender_id: user.id, body });
    if (error) throw error;
    if (active === id && $('message').value === original) $('message').value = '';
    await refreshMessages();
  } catch (error) { fail(error); }
  finally { $('send').disabled = !active; }
});
// Callback sincrono: evita chamadas Auth aninhadas no evento de sessao.
supabase.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => { void showSession(session).catch(fail); }, 0);
});
try {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  await showSession(data.session);
} catch (error) { $('auth-panel').hidden = false; fail(error); }
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && user) { void loadConversations().catch(fail); void refreshMessages(); }
});
