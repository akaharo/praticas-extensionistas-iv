import { authenticate, configured, currentUser, rpc, signOut } from './api.js';

const $ = id => document.getElementById(id);
const categories = ['Eletroportáteis', 'Móveis', 'Roupas', 'Bicicletas', 'Outros'];
const statusLabels = {
  aberto: 'Aberto', aceito: 'Aceito', combinado: 'Combinado', concluido: 'Concluído', cancelado: 'Cancelado',
};
const examples = [
  { id: 'ex-1', title: 'Ventilador parou de girar', category: 'Eletroportáteis', district: 'Centro',
    description: 'Faz barulho ao ligar, mas a hélice fica parada.', status: 'aberto' },
  { id: 'ex-2', title: 'Banco de madeira ficou bambo', category: 'Móveis', district: 'Bela Vista',
    description: 'Uma das pernas está frouxa. Preciso de ajuda para firmar a peça.', status: 'combinado' },
  { id: 'ex-3', title: 'Freio da bicicleta está frouxo', category: 'Bicicletas', district: 'Jardim América',
    description: 'A manete do freio dianteiro chega até o guidão.', status: 'aberto' },
];

const tabs = { public: $('public-tab'), mine: $('mine-tab'), moderator: $('moderator-tab') };
const mobileTabs = { public: $('mobile-public'), mine: $('mobile-account') };
const pageTitles = { public: 'Pedidos do bairro', mine: 'Meus pedidos', moderator: 'Denúncias' };
const filters = $('filters');
const filterToggle = $('toggle-filters');
const dialog = $('dialog');
const body = $('dialog-body');
const savedKey = 'conserta-bairro-public:' + new URL('./', location.href).href;
let page = 'public';
let listing = 'loading';
let rows = [];
let version = 0;
let isModerator = false;
let installPrompt;

function message(id, value) {
  $(id).textContent = value;
  $(id).hidden = !value;
}

function el(tag, value = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function button(label, handler, primary = false) {
  const node = el('button', label);
  node.type = 'button';
  node.className = 'button ' + (primary ? 'primary' : 'quiet');
  node.addEventListener('click', handler);
  return node;
}

function fillCategories(select) {
  for (const category of categories) select.add(new Option(category, category));
}

function withoutAccents(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function showDialog(title) {
  $('dialog-title').textContent = title;
  message('dialog-feedback', '');
  body.replaceChildren();
  if (!dialog.open) dialog.showModal();
}

function dialogForm(markup, label, submit) {
  const form = el('form');
  form.className = 'dialog-form';
  form.innerHTML = markup;
  const send = el('button', label);
  send.type = 'submit';
  send.className = 'button primary';
  form.append(send);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    send.disabled = true;
    message('dialog-feedback', '');
    try {
      await submit(new FormData(form));
    } catch (error) {
      reportError(error, 'dialog-feedback');
    } finally {
      send.disabled = false;
    }
  });
  body.append(form);
  return form;
}

function reportError(error, target = 'feedback') {
  if (error.status === 401) {
    sessionChanged();
    if (page !== 'public') switchPage('public');
  }
  const detail = error instanceof TypeError || error.name === 'TimeoutError'
    ? 'Falha de conexão. Tente novamente quando estiver on-line.'
    : error.message;
  message(target, detail);
}

function openAccount(mode = 'login') {
  if (!configured || !navigator.onLine) {
    showDialog('Acesso à conta');
    message('dialog-feedback', configured ? 'Conecte-se à internet para entrar.' : 'Este ambiente mostra apenas pedidos de exemplo.');
    return;
  }
  const createAccount = mode === 'signup';
  showDialog(createAccount ? 'Criar conta' : 'Entrar');
  dialogForm(
    '<label>E-mail <input type="email" name="email" autocomplete="email" required></label>' +
    '<label>Senha <input type="password" name="password" autocomplete="' +
    (createAccount ? 'new-password' : 'current-password') + '" minlength="6" required></label>',
    createAccount ? 'Criar conta' : 'Entrar',
    async data => {
      const user = await authenticate(mode, data.get('email').trim(), data.get('password'));
      if (!user) {
        message('dialog-feedback', 'Confira seu e-mail e confirme o cadastro. Depois, volte para entrar.');
        return;
      }
      dialog.close();
      message('feedback', 'Você entrou na sua conta.');
      await loadPermissions();
    },
  );
  body.append(button(createAccount ? 'Já tenho conta' : 'Criar conta', () => openAccount(createAccount ? 'login' : 'signup')));
}

function sessionChanged() {
  const user = currentUser();
  $('account').hidden = Boolean(user);
  $('sign-out').hidden = !user;
  $('list-navigation').hidden = !user;
  $('mobile-account-label').textContent = user ? 'Meus pedidos' : 'Conta';
  tabs.mine.hidden = !user;
  tabs.moderator.hidden = !user || !isModerator;
}

async function loadPermissions() {
  const user = currentUser();
  isModerator = false;
  sessionChanged();
  if (!user || !navigator.onLine) return;
  try {
    const allowed = await rpc('is_moderator');
    if (currentUser() === user) isModerator = allowed === true;
  } catch (error) {
    if (error.status === 401 && !currentUser()) reportError(error);
  }
  sessionChanged();
}

function guardAction() {
  if (!configured || !navigator.onLine || !currentUser()) {
    openAccount();
    return false;
  }
  return true;
}

function openCreate() {
  if (!guardAction()) return;
  showDialog('Abrir pedido');
  const form = dialogForm(
    '<label>Objeto <input name="p_title" placeholder="Cadeira com pé solto" minlength="3" maxlength="80" required></label>' +
    '<label>Bairro <input name="p_district" placeholder="Centro" minlength="2" maxlength="60" required></label>' +
    '<label>Categoria <select name="p_category" required><option value="">Selecione</option></select></label>' +
    '<label>Descrição pública <textarea name="p_description" placeholder="Conte o que precisa de reparo" minlength="10" maxlength="500" required></textarea></label>' +
    '<label>Contato para o voluntário (opcional) <input name="p_contact" maxlength="120"></label>' +
    '<p class="district">Use o campo de contato para combinar o reparo. Evite divulgar endereço residencial.</p>',
    'Publicar pedido', async data => {
      await rpc('create_request', Object.fromEntries(data));
      dialog.close();
      message('feedback', 'Pedido publicado.');
      await openBoard('mine');
    },
  );
  fillCategories(form.elements.p_category);
}

async function saveAction(name, payload, notice, nextPage = page) {
  await rpc(name, payload);
  dialog.close();
  message('feedback', notice);
  if (nextPage !== page) {
    await openBoard(nextPage);
    return;
  }
  await switchPage(nextPage);
}

function confirmAction(title, label, name, payload, notice, nextPage = page) {
  if (!guardAction()) return;
  showDialog(title);
  dialogForm('', label, () => saveAction(name, payload, notice, nextPage));
}

function schedule(row) {
  if (!guardAction()) return;
  showDialog('Combinar encontro');
  dialogForm(
    '<label>Local público <input name="place" minlength="5" maxlength="160" required></label>' +
    '<label>Data e hora local <input name="date" type="datetime-local" required></label>',
    'Salvar encontro', async data => {
      const date = new Date(data.get('date'));
      if (!(date.getTime() > Date.now())) throw new Error('Escolha uma data e hora futuras.');
      await saveAction('transition_request', {
        p_id: row.id, p_action: 'schedule', p_place: data.get('place'), p_scheduled_at: date.toISOString(),
      }, 'Encontro atualizado.');
    },
  );
}

function openReport(row) {
  if (!guardAction()) return;
  showDialog('Denunciar pedido');
  dialogForm('<label>Motivo <textarea name="reason" minlength="5" maxlength="250" required></textarea></label>',
    'Enviar denúncia', data => saveAction('report_request', {
      p_id: row.id, p_reason: data.get('reason'),
    }, 'Denúncia enviada.'));
}

function renderCard(row) {
  const card = $('card').content.firstElementChild.cloneNode(true);
  card.querySelector('h3').textContent = row.title;
  card.querySelector('.category-label').textContent = row.category ?? 'Denúncia';
  card.dataset.category = row.category ?? '';
  const status = card.querySelector('.status');
  status.hidden = !row.status;
  status.textContent = statusLabels[row.status] ?? '';
  status.dataset.status = row.status ?? '';
  card.querySelector('.district-name').textContent = row.district;
  card.querySelector('.description').textContent = row.description;
  const details = card.querySelector('.card-details');
  const actions = card.querySelector('.card-actions');
  if (page === 'moderator') {
    details.append(el('strong', 'Motivo'), el('p', row.reason));
    for (const [label, hide] of [['Ocultar pedido', true], ['Manter pedido', false]]) {
      actions.append(button(label, () => confirmAction(label + '?', label, 'moderate_request',
        { p_id: row.id, p_hide: hide }, 'Denúncia analisada.')));
    }
  }
  if (page === 'public' && configured && navigator.onLine) {
    if (row.status === 'aberto') {
      actions.append(button('Oferecer ajuda', () => confirmAction('Aceitar pedido?', 'Aceitar pedido',
        'transition_request', { p_id: row.id, p_action: 'accept' }, 'Você aceitou o pedido.', 'mine'), true));
    }
    actions.append(button('Denunciar', () => openReport(row)));
  }
  if (page === 'mine') {
    details.append(el('p', row.relationship === 'morador' ? 'Seu pedido' : 'Você ofereceu ajuda'));
    if (row.contact) details.append(cardDetail('Contato', row.contact));
    if (row.place && row.scheduled_at) {
      const date = new Date(row.scheduled_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      details.append(cardDetail('Encontro', row.place + ' · ' + date));
    }
    if (row.can_schedule && ['aceito', 'combinado'].includes(row.status)) {
      actions.append(button(row.place ? 'Remarcar encontro' : 'Combinar encontro', () => schedule(row), true));
    }
    if (row.status === 'combinado') {
      actions.append(button('Concluir', () => confirmAction('Concluir pedido?', 'Concluir',
        'transition_request', { p_id: row.id, p_action: 'complete' }, 'Pedido concluído.')));
    }
    if (row.relationship === 'morador' && ['aberto', 'aceito', 'combinado'].includes(row.status)) {
      actions.append(button('Cancelar', () => confirmAction('Cancelar pedido?', 'Cancelar pedido',
        'transition_request', { p_id: row.id, p_action: 'cancel' }, 'Pedido cancelado.')));
    }
  }
  details.hidden = !details.childElementCount;
  actions.hidden = !actions.childElementCount;
  return card;
}

function cardDetail(label, value) {
  const line = el('p');
  line.append(el('strong', label), el('span', value));
  return line;
}

function resetFilters() {
  filters.reset();
  render();
  filters.elements.district.focus();
}

function renderEmpty(filtered) {
  const empty = el('section');
  empty.className = 'empty';
  const mark = el('span');
  mark.className = 'empty-mark';
  mark.setAttribute('aria-hidden', 'true');
  const icon = el('span');
  icon.className = 'icon icon-list';
  mark.append(icon);
  empty.append(mark);
  if (listing === 'unavailable') {
    empty.append(el('h3', 'Consulta indisponível'));
    if (navigator.onLine) empty.append(button('Tentar novamente', () => switchPage(page)));
  } else if (filtered) {
    empty.append(el('h3', 'Nenhum pedido encontrado'), el('p', 'Altere o bairro ou limpe os filtros para ver mais pedidos.'));
  } else if (page === 'moderator') {
    empty.append(el('h3', 'Nenhuma denúncia em aberto'));
  } else {
    empty.append(el('h3', page === 'mine' ? 'Você ainda não tem pedidos' : 'Ainda não há pedidos no painel'));
    if (configured && navigator.onLine) {
      empty.append(el('p', 'Informe o objeto, o bairro e o que precisa de reparo.'), button('Abrir um pedido', openCreate, true));
    }
  }
  return empty;
}

function render() {
  const fields = new FormData(filters);
  const district = withoutAccents(fields.get('district').trim());
  const category = fields.get('category');
  const status = fields.get('status');
  const filtered = page !== 'moderator' && Boolean(district || category || status);
  const extraFilters = Number(Boolean(category)) + Number(Boolean(status));
  message('filter-badge', extraFilters ? String(extraFilters) : '');
  $('clear-filters').hidden = !filtered;
  $('cards').setAttribute('aria-busy', String(listing === 'loading'));
  if (listing === 'loading') {
    $('count').textContent = 'Carregando…';
    $('cards').replaceChildren();
    return;
  }
  const selected = page === 'moderator' ? rows : rows.filter(row =>
    withoutAccents(row.district).includes(district) &&
    (!category || row.category === category) && (!status || row.status === status)
  );
  const label = page === 'moderator' ? 'denúncia' : 'pedido';
  const plural = selected.length === 1 ? '' : 's';
  $('count').textContent = listing === 'unavailable' ? '' : selected.length + ' ' + label + plural;
  const content = selected.length ? selected.map(renderCard) : [renderEmpty(filtered)];
  $('cards').replaceChildren(...content);
}

function loadSnapshot() {
  try { return JSON.parse(localStorage.getItem(savedKey) ?? 'null'); } catch { return null; }
}

async function switchPage(nextPage) {
  const active = ++version;
  page = nextPage;
  listing = 'loading';
  $('intro').hidden = page !== 'public';
  $('board-title').textContent = pageTitles[page];
  $('create-in-mine').hidden = page !== 'mine';
  for (const [name, tab] of Object.entries(tabs)) tab.setAttribute('aria-pressed', String(name === page));
  for (const [name, tab] of Object.entries(mobileTabs)) tab.setAttribute('aria-current', name === page ? 'page' : 'false');
  filters.hidden = page === 'moderator';
  rows = [];
  message('connection', '');
  render();

  try {
    if (!configured) {
      rows = examples;
      message('connection', 'Demonstração com pedidos de exemplo.');
    } else {
      const name = { public: 'list_requests', mine: 'my_requests', moderator: 'list_reports' }[page];
      const result = await rpc(name, undefined, page !== 'public');
      if (active !== version) return;
      rows = result;
      if (page === 'public') {
        try { localStorage.setItem(savedKey, JSON.stringify({ rows, time: Date.now() })); } catch { /* Armazenamento indisponível. */ }
      }
    }
    listing = 'ready';
  } catch (error) {
    if (active !== version) return;
    const snapshot = page === 'public' ? loadSnapshot() : null;
    if (snapshot && Array.isArray(snapshot.rows)) {
      rows = snapshot.rows;
      listing = 'ready';
      const time = new Date(snapshot.time).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      message('connection', 'Sem acesso à API. Última consulta pública: ' + time + '.');
    } else {
      listing = 'unavailable';
      message('connection', page === 'public'
        ? 'A lista pública está indisponível. Tente novamente com conexão.'
        : 'Conecte-se para consultar esta lista.');
    }
    if (error.status === 401) {
      reportError(error);
      return;
    }
  }
  render();
}

function openBoard(nextPage) {
  const loading = switchPage(nextPage);
  $('board-title').focus({ preventScroll: true });
  $('pedidos').scrollIntoView({ block: 'start' });
  return loading;
}

$('account').addEventListener('click', () => openAccount());
$('sign-out').addEventListener('click', async () => {
  try { await signOut(); } catch (error) { reportError(error); }
  isModerator = false;
  sessionChanged();
  await switchPage('public');
});
$('create').addEventListener('click', openCreate);
$('create-in-mine').addEventListener('click', openCreate);
$('mobile-create').addEventListener('click', openCreate);
mobileTabs.public.addEventListener('click', () => openBoard('public'));
mobileTabs.mine.addEventListener('click', () => {
  if (currentUser()) openBoard('mine');
  else openAccount();
});
for (const [name, tab] of Object.entries(tabs)) tab.addEventListener('click', () => openBoard(name));
filters.addEventListener('submit', event => event.preventDefault());
filters.addEventListener('input', render);
$('clear-filters').addEventListener('click', resetFilters);
filterToggle.addEventListener('click', () => {
  const expanded = String(filterToggle.getAttribute('aria-expanded') !== 'true');
  filterToggle.setAttribute('aria-expanded', expanded);
  filters.dataset.expanded = expanded;
});
fillCategories(filters.elements.category);

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener('appinstalled', () => { $('install').hidden = true; });
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install').hidden = true;
$('install').addEventListener('click', async () => {
  if (installPrompt) {
    const event = installPrompt;
    installPrompt = null;
    try {
      await event.prompt();
      return;
    } catch {
      // Alguns navegadores deixam a instalação apenas no menu.
    }
  }
  showDialog('Instalar Conserta Bairro');
  body.append(el('p', 'No Android ou computador, abra o menu do navegador e procure “Instalar app” ou “Adicionar à tela inicial”.'));
  body.append(el('p', 'No iPhone, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.'));
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
window.addEventListener('online', () => { loadPermissions(); switchPage(page); });
window.addEventListener('offline', () => { dialog.close(); switchPage('public'); });

const authHash = new URLSearchParams(location.hash.slice(1));
if (authHash.has('access_token') || authHash.has('error_code')) {
  history.replaceState(null, '', location.pathname + location.search);
  message('feedback', authHash.has('error_code')
    ? 'O link de confirmação expirou ou é inválido.' : 'Cadastro confirmado. Entre na sua conta.');
}
sessionChanged();
switchPage('public');
loadPermissions();
