import { supabase } from './supabase-client.js';

const $ = id => document.getElementById(id);
let userId = null;
let sessionVersion = 0;
let selected = null;
let selection = 0;
let messageChannel = null, noticeTimer = null, listSignature = null;
let realtimeConnected = false, systemNotices = false, invitesReady = false;
let pendingInvites = new Set(), messageLoad = 0;
const unread = new Map(), observed = new Set(), desktopNotices = new Map();
let loading = false;
let rerun = false;
let busy = false;
let items = new Map();

const status = message => { $('status').textContent = message; };
function fail(error) {
  if (['PGRST202','PGRST205','42P01','42703'].includes(error?.code)) {
    status('As proteções do chat ainda não foram instaladas neste ambiente.');
  } else if (error?.message === 'Limite de convites atingido. Tente novamente mais tarde.') {
    status(error.message);
  } else {
    status('Não foi possível concluir. Atualize a lista e tente novamente.');
  }
}

const noticePermission = () => window.isSecureContext && typeof window.Notification === 'function'
  ? window.Notification.permission : 'unavailable';
const noticeKey = () => 'nexum.chat.notices.' + userId;
function readNoticePref() {
  try { return window.localStorage.getItem(noticeKey()) === 'yes'; } catch { return false; }
}
function saveNoticePref() {
  try { window.localStorage.setItem(noticeKey(), systemNotices ? 'yes' : 'no'); } catch { /* session only */ }
}
function clearDesktopNotices() {
  for (const notice of desktopNotices.values()) notice.close();
  desktopNotices.clear();
}
function renderNoticePref() {
  const p = noticePermission();
  const enabled = p === 'granted' && systemNotices;
  const button = $('enable-chat-notices');
  button.disabled = p === 'unavailable' || p === 'denied';
  button.textContent = enabled ? 'Desativar avisos do navegador' : 'Ativar avisos do navegador';
  $('chat-notice-permission').textContent = p === 'unavailable' ? 'Avisos de sistema indisponíveis neste navegador.' :
    p === 'denied' ? 'Avisos bloqueados. Você pode liberar nas permissões do site.' :
    enabled ? 'Avisos sem nome ou conteúdo, enquanto o chat estiver aberto.' :
    'Opcional: o navegador só pede permissão quando você ativa aqui.';
}
function desktopNotice(kind) {
  if (!userId || !document.hidden || !systemNotices || noticePermission() !== 'granted') return;
  try {
    desktopNotices.get(kind)?.close();
    const notice = new window.Notification('Nexum', {
      body: kind === 'invite' ? 'Você tem um novo convite.' : 'Você tem uma nova mensagem.',
      tag: 'nexum-chat-' + kind
    });
    desktopNotices.set(kind, notice);
    notice.onclick = () => { window.focus(); notice.close(); };
  } catch { $('chat-notice-permission').textContent = 'Avisos de sistema indisponíveis aqui. Confira os avisos no chat.'; }
}
function renderNotices() {
  const sum = [...unread.values()].reduce((n, value) => n + value, 0);
  const label = pendingInvites.size + ' convite(s) pendente(s) · ' + sum + ' mensagem(ns) nova(s) nesta aba';
  if ($('chat-notice-count').textContent !== label) $('chat-notice-count').textContent = label;
  for (const button of $('conversation-list').querySelectorAll('button')) {
    const item = items.get(button.dataset.id);
    if (!item) continue;
    const n = unread.get(item.id) ?? 0;
    const title = item.label + (n ? ' · ' + n + ' nova(s)' : '');
    if (button.textContent !== title) button.textContent = title;
  }
}
function trackInvites() {
  const next = new Set([...items.values()].filter(x => x.state === 'pending').map(x => x.id));
  const incoming = invitesReady && [...next].some(id => !pendingInvites.has(id));
  pendingInvites = next;
  invitesReady = true;
  renderNotices();
  if (incoming) desktopNotice('invite');
}
function resetNotices() {
  if (messageChannel) { void supabase.removeChannel(messageChannel); messageChannel = null; }
  if (noticeTimer !== null) { window.clearInterval(noticeTimer); noticeTimer = null; }
  clearDesktopNotices();
  pendingInvites = new Set();
  invitesReady = realtimeConnected = systemNotices = false;
  unread.clear();
  observed.clear();
  listSignature = null;
  $('chat-notice-count').textContent = '';
}
function startNotices() {
  const version = sessionVersion;
  systemNotices = readNoticePref();
  renderNoticePref();
  // INSERT via Realtime aplica a mesma política de leitura por participante.
  messageChannel = supabase.channel('nexum-chat:' + userId + ':' + version)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'nexum_messages' }, ({ new: event }) => {
      if (version !== sessionVersion || !userId || !event?.id || !event.conversation_id || observed.has(event.id)) return;
      observed.add(event.id);
      if (observed.size > 256) observed.delete(observed.values().next().value);
      if (event.sender_id !== userId) {
        unread.set(event.conversation_id, (unread.get(event.conversation_id) ?? 0) + 1);
        renderNotices();
        desktopNotice('message');
      }
      if (selected?.id === event.conversation_id) void loadMessages().catch(fail);
      else if (!items.has(event.conversation_id)) void loadConversations().catch(fail);
    })
    .subscribe(state => {
      if (version !== sessionVersion) return;
      realtimeConnected = state === 'SUBSCRIBED';
      if (realtimeConnected) void loadMessages().catch(fail);
    });
  noticeTimer = window.setInterval(() => {
    if (version !== sessionVersion) return;
    void loadConversations().then(() => {
      if (!realtimeConnected && version === sessionVersion && !document.hidden) return loadMessages();
    }).catch(fail);
  }, 15000);
}
$('enable-chat-notices').addEventListener('click', async () => {
  if (!userId) return;
  const version = sessionVersion;
  let p = noticePermission();
  if (systemNotices && p === 'granted') {
    systemNotices = false;
    saveNoticePref();
    clearDesktopNotices();
  } else {
    if (p === 'default') {
      try { p = await window.Notification.requestPermission(); } catch { p = 'unavailable'; }
    }
    if (version !== sessionVersion) return;
    systemNotices = p === 'granted';
    saveNoticePref();
  }
  renderNoticePref();
});

function renderMessage(message) {
  const bubble = document.createElement('article');
  bubble.className = message.sender_id === userId ? 'bubble mine' : 'bubble';
  const meet = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;
  for (const part of message.body.split(/(https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3})(?![a-z0-9._/?#%-])/gi)) {
    if (meet.test(part)) {
      const link = document.createElement('a');
      link.href = part;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'meet-link';
      link.textContent = 'Entrar no Google Meet ↗';
      bubble.append(link);
    } else {
      bubble.append(document.createTextNode(part));
    }
  }
  const time = document.createElement('small');
  time.textContent = (message.sender_id === userId ? 'Você' : 'Participante') +
    ' · ' + new Date(message.created_at).toLocaleString('pt-BR');
  bubble.append(time);
  return bubble;
}

async function loadMessages() {
  if (!selected || selected.state === 'pending') return;
  const { id } = selected;
  const token = selection;
  const requestNumber = ++messageLoad;
  const { data, error } = await supabase.from('nexum_messages').select('id,sender_id,body,created_at')
    .eq('conversation_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
  if (token !== selection || selected?.id !== id || requestNumber !== messageLoad) return;
  if (error) throw error;
  $('messages').replaceChildren(...data.reverse().map(renderMessage));
  if (!data.length) $('messages').textContent = 'Ainda não há mensagens.';
  $('messages').scrollTop = $('messages').scrollHeight;
  if (!document.hidden && unread.delete(id)) renderNotices();
}

function renderActions() {
  const pending = selected?.state === 'pending';
  const active = selected?.state === 'active';
  $('invite-actions').hidden = !pending;
  $('safety-actions').hidden = !selected;
  $('block-chat').hidden = !(pending || active);
  $('message-form').hidden = !active;
  $('send').disabled = !active || busy;
  $('message').disabled = !active || busy;
  for (const id of ['accept-chat','decline-chat','block-chat','report-chat','send-report']) {
    $(id).disabled = busy;
  }
}

function selectConversation(item) {
  ++selection;
  const token = selection;
  selected = item;
  $('messages').replaceChildren();
  $('message-form').reset();
  $('report-form').reset();
  $('report-form').hidden = true;
  $('conversation-title').textContent = item?.label ?? 'Escolha uma conversa';
  $('conversation-detail').textContent = !item ? 'Escolha uma conversa ou envie um convite.' :
    item.state === 'pending' ? 'Aceite o convite antes de conversar. O nome mostrado é informado pelo remetente.' :
    item.state === 'blocked' ? 'Conversa bloqueada. Não é possível enviar novas mensagens.' :
    'Somente as contas participantes têm acesso pelo aplicativo. Evite enviar dados pessoais.';
  for (const node of $('conversation-list').querySelectorAll('button')) {
    node.setAttribute('aria-pressed', String(node.dataset.id === item?.id));
  }
  renderActions();
  if (!item || item.state === 'pending') return;
  void loadMessages().catch(error => { if (token === selection) fail(error); });
}

async function loadConversations() {
  if (!userId) return;
  if (loading) { rerun = true; return; }
  loading = true;
  try {
    do {
      rerun = false;
      const version = sessionVersion;
      const [rows, invites] = await Promise.all([
        supabase.from('nexum_conversations').select('id,created_at,consent_state').order('created_at', { ascending: false }),
        supabase.rpc('nexum_chat_invites')
      ]);
      if (version !== sessionVersion) continue;
      if (rows.error || invites.error) throw rows.error || invites.error;
      const names = new Map(invites.data.map(invite => [invite.conversation_id, invite.sender_label]));
      items = new Map(rows.data.map((row, index) => [row.id, {
        id: row.id, state: row.consent_state,
        label: row.consent_state === 'pending' ? 'Convite · ' + (names.get(row.id) || 'Participante') :
          'Conversa ' + (index + 1) + ' · ' + new Date(row.created_at).toLocaleDateString('pt-BR') +
          (row.consent_state === 'blocked' ? ' · Bloqueada' : '')
      }]));
      const signature = JSON.stringify([...items.values()]);
      if (signature !== listSignature) {
        listSignature = signature;
        $('conversation-list').replaceChildren(...Array.from(items.values(), item => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.id = item.id;
          button.textContent = item.label;
          button.setAttribute('aria-pressed', String(selected?.id === item.id));
          button.addEventListener('click', () => selectConversation(item));
          return button;
        }));
        if (!items.size) $('conversation-list').textContent = 'Nenhum convite ou conversa disponível.';
      }
      trackInvites();
      if (selected) {
        const updated = items.get(selected.id);
        if (!updated || updated.state !== selected.state) selectConversation(updated ?? null);
        else {
          selected = updated;
          $('conversation-title').textContent = updated.label;
        }
      }
    } while (rerun && userId);
  } finally { loading = false; }
}

async function showSession(session) {
  const next = session?.user?.id ?? null;
  if (next !== userId) {
    ++sessionVersion;
    resetNotices();
    userId = next;
    items.clear();
    $('conversation-list').replaceChildren();
    $('new-conversation').reset();
    selectConversation(null);
    if (next) startNotices();
  }
  $('account-email').textContent = session?.user?.email ?? '';
  $('auth-panel').hidden = !!next;
  $('chat-panel').hidden = !next;
  if (!next) {
    status('Entre na Nexum para acessar suas conversas.');
    return;
  }
  status('Conta conectada. Envie um convite ou escolha uma conversa.');
  await loadConversations();
}

$('sign-out').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut(); if (error) fail(error);
});
$('refresh-chat').addEventListener('click', () => {
  void loadConversations().then(loadMessages).catch(fail);
});
$('new-conversation').addEventListener('submit', async event => {
  event.preventDefault();
  if (!userId || !event.submitter || event.submitter.disabled) return;
  const version = sessionVersion;
  event.submitter.disabled = true;
  try {
    const { error } = await supabase.rpc('nexum_request_chat', { p_email: $('recipient').value.trim() });
    if (version !== sessionVersion) return;
    if (error) throw error;
    $('recipient').value = '';
    status('Pedido registrado. Se o destinatário estiver disponível, verá um convite na página Conversas. O chat só abre após o aceite.');
  } catch (error) { if (version === sessionVersion) fail(error); }
  finally { event.submitter.disabled = false; }
});

async function action(fn, extra, confirmation) {
  if (!selected || !userId || busy) return false;
  const version = sessionVersion;
  const id = selected.id;
  busy = true;
  renderActions();
  try {
    const { error } = await supabase.rpc(fn, { p_conversation: id, ...extra });
    if (version !== sessionVersion) return false;
    if (error) throw error;
    status(confirmation);
    await loadConversations();
    return true;
  } catch (error) {
    if (version === sessionVersion) fail(error);
    return false;
  } finally { busy = false; renderActions(); }
}

$('accept-chat').addEventListener('click', () =>
  void action('nexum_respond_chat', { p_accept: true }, 'Convite aceito. Você já pode conversar.'));
$('decline-chat').addEventListener('click', () =>
  void action('nexum_respond_chat', { p_accept: false }, 'Convite recusado.'));
$('block-chat').addEventListener('click', () => {
  if (window.confirm('Bloquear novas mensagens nesta conversa? Não dá para desfazer pelo aplicativo.')) {
    void action('nexum_block_chat', {}, 'Conversa bloqueada para novos envios.');
  }
});
$('report-chat').addEventListener('click', () => {
  $('report-form').hidden = !$('report-form').hidden;
  if (!$('report-form').hidden) $('report-reason').focus();
});
$('report-form').addEventListener('submit', async event => {
  event.preventDefault();
  const token = selection;
  const submitted = await action('nexum_report_chat', { p_reason: $('report-reason').value },
    'Denúncia registrada. O envio não substitui ajuda imediata.');
  if (submitted && token === selection) {
    $('report-form').reset();
    $('report-form').hidden = true;
  }
});

$('message-form').addEventListener('submit', async event => {
  event.preventDefault();
  const body = $('message').value.trim();
  if (!body || selected?.state !== 'active' || !userId || busy) return;
  const token = selection;
  busy = true;
  renderActions();
  try {
    const { error } = await supabase.from('nexum_messages').insert({
      conversation_id: selected.id, sender_id: userId, body
    });
    if (token !== selection) return;
    if (error) throw error;
    $('message').value = '';
    await loadMessages();
  } catch (error) {
    if (token === selection) {
      fail(error);
      await loadConversations().catch(fail);
    }
  } finally { busy = false; renderActions(); }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && userId) {
    renderNoticePref();
    void loadConversations().then(loadMessages).catch(fail);
  }
});
supabase.auth.onAuthStateChange((_event, session) => {
  window.setTimeout(() => { void showSession(session).catch(fail); }, 0);
});
try {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  await showSession(data.session);
} catch (error) { fail(error); }
