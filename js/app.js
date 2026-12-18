import * as C from './config.js';
import { esc, hoje, addDias, inicioMes, fmtData, fmtDataHora, diaSemana, gerarHorarios, paraMin, toast, modal, baixarCSV, resumo } from './util.js';
import { criarTelasProntuario, ESPECIALIDADES } from './prontuarios.js';
import { criarStoreLocal } from './store-local.js';

const $app = document.getElementById('app');
const $topo = document.getElementById('topo');
let store = null;
let me = null;
let modoRecuperacao = false; // chegou pelo link "redefinir senha" do e-mail
const telasPront = criarTelasProntuario({ $app, ir: (...a) => ir(...a), getStore: () => store, getMe: () => me });

const STATUS = [['realizado', 'Realizado'], ['falta', 'Falta'], ['cancelado', 'Cancelado']];
const STATUS_LABEL = { pendente: 'Pendente', realizado: 'Realizado', falta: 'Falta', cancelado: 'Cancelado' };
const FOLHA_LABEL = { aberta: 'Em preenchimento', enviada: 'Enviada à recepção', conferida: 'Conferida' };
const TURNOS = ['', 'Manhã', 'Tarde', 'Manhã e tarde', 'Noite'];
const ehRecepcao = () => me?.papel === 'recepcao';

boot().catch(e => {
  console.error(e);
  $app.innerHTML = `<div class="aviso aviso-erro">Erro ao iniciar: ${esc(e.message)}</div>`;
});

async function boot() {
  const forcarDemo = new URLSearchParams(location.search).has('demo'); // ?demo = treino, sem tocar no banco
  const hashInicial = new URLSearchParams(location.hash.replace(/^#/, ''));
  modoRecuperacao = hashInicial.get('type') === 'recovery';
  if (C.SUPABASE_URL && C.SUPABASE_ANON_KEY && !forcarDemo) {
    const { criarStoreSupabase } = await import('./store-supabase.js');
    store = await criarStoreSupabase(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  } else {
    store = criarStoreLocal();
  }
  me = await store.init();
  if (hashInicial.has('access_token') || hashInicial.has('error_description')) {
    history.replaceState(null, '', location.pathname + location.search); // limpa tokens da URL
    if (hashInicial.has('error_description')) toast('O link expirou ou já foi usado. Peça um novo à recepção.', 'erro');
  }
  window.addEventListener('hashchange', rota);
  await rota();
}

// ------------------------------------------------------------------ rotas
function lerRota() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  return { path: path || '', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}
function ir(path, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const h = '#' + path + (qs ? '?' + qs : '');
  if ((location.hash || '#') === h) rota(); else location.hash = h;
}

async function rota() {
  let { path, params } = lerRota();
  if (!me) { renderTopo(); return viewLogin(); }
  if (modoRecuperacao || me.trocar_senha) { renderTopo(); return viewNovaSenha(); }
  if (!me.ativo) { renderTopo(); return viewAguardando(); }
  const views = { '/folha': viewFolha, '/pacientes': viewPacientes, '/relatorio': viewRelatorio, '/prontuarios': telasPront.lista, '/prontuario': telasPront.editor };
  if (ehRecepcao()) Object.assign(views, { '/recepcao': viewRecepcao, '/equipe': viewEquipe });
  if (!views[path]) path = ehRecepcao() ? '/recepcao' : '/folha';
  renderTopo(path);
  $app.innerHTML = '<p class="carregando">Carregando…</p>';
  try { await views[path](params); }
  catch (e) { console.error(e); $app.innerHTML = `<div class="aviso aviso-erro">${esc(e.message)}</div>`; }
}

function renderTopo(atual = '') {
  const abas = !me?.ativo ? [] : ehRecepcao()
    ? [['/recepcao', 'Conferência'], ['/folha', 'Folhas'], ['/prontuarios', 'Prontuários'], ['/pacientes', 'Pacientes'], ['/relatorio', 'Relatório'], ['/equipe', 'Equipe']]
    : [['/folha', 'Folha do dia'], ['/prontuarios', 'Prontuários'], ['/pacientes', 'Meus pacientes'], ['/relatorio', 'Relatório']];
  if (atual === '/prontuario') atual = '/prontuarios';
  $topo.innerHTML = `
    <div class="topo-linha">
      <a class="marca" href="#" aria-label="Instituto Ressignificar — início" style="text-decoration:none;color:inherit">
        <img class="marca-icone" src="icon.svg" alt="">
        <div class="marca-texto"><span class="inst">INSTITUTO</span>
          <span class="nome">Ressi<span class="g">g</span>nific<span class="ar">ar</span></span>
          <small>Controle de atendimentos</small></div></a>
      <div class="usuario">
        <button class="btn btn-ic btn-tema" id="tema" aria-label="Alternar tema claro/escuro" title="Tema claro/escuro">${iconeTema()}</button>
        ${me ? `<details class="menu-usuario">
          <summary aria-label="Menu da conta"><span class="avatar" aria-hidden="true">${esc((me.nome || '?').trim()[0] || '?').toUpperCase()}</span>
            <span class="menu-nome">${esc(me.nome)}<small>${ehRecepcao() ? 'Recepção' : 'Terapeuta'}</small></span></summary>
          <div class="menu">
            <div class="menu-cab"><strong>${esc(me.nome)}</strong><small>${esc(me.email || '')}</small></div>
            <button type="button" id="minha-senha">Alterar minha senha</button>
            <button type="button" id="sair">Sair</button>
          </div></details>` : ''}
      </div>
    </div>
    ${store?.demo ? '<div class="faixa-demo">Modo demonstração: os dados ficam só neste navegador.</div>' : ''}
    ${abas.length ? `<nav class="abas">${abas.map(([h, t]) => `<a href="#${h}" class="${atual === h ? 'ativa' : ''}">${t}</a>`).join('')}</nav>` : ''}`;
  $topo.querySelector('#sair')?.addEventListener('click', async () => {
    await store.sair(); me = null; modoRecuperacao = false; history.replaceState(null, '', location.pathname + location.search); rota();
  });
  $topo.querySelector('#minha-senha')?.addEventListener('click', () => {
    $topo.querySelector('.menu-usuario').open = false;
    viewNovaSenha({ voluntaria: true });
  });
  $topo.querySelector('#tema').onclick = () => {
    const escuro = temaAtual() === 'dark';
    aplicarTema(escuro ? 'light' : 'dark');
    $topo.querySelector('#tema').innerHTML = iconeTema();
  };
}

// ------------------------------------------------------------------ tema claro/escuro
function temaAtual() {
  return document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function aplicarTema(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('tema', t); } catch { /* sem armazenamento */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#1d1b18' : '#fbf6ee');
}
function iconeTema() {
  return temaAtual() === 'dark'
    ? '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g></svg>'
    : '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor"/></svg>';
}
document.addEventListener('click', e => { // fecha o menu da conta ao clicar fora
  const m = document.querySelector('.menu-usuario[open]');
  if (m && !m.contains(e.target)) m.open = false;
});

// ------------------------------------------------------------------ senha
function viewNovaSenha({ voluntaria = false } = {}) {
  const motivo = voluntaria ? 'Escolha uma nova senha para a sua conta.'
    : modoRecuperacao ? 'Você abriu o link de redefinição. Crie sua nova senha.'
    : 'A recepção definiu uma senha provisória para você. Por segurança, crie agora a sua própria senha.';
  $app.innerHTML = `
    <section class="cartao login">
      <h1>${voluntaria ? 'Alterar minha senha' : 'Criar nova senha'}</h1>
      <p class="sutil" style="text-align:center">${motivo}</p>
      <form id="f-senha" class="form">
        <label class="campo"><span>Nova senha</span><input name="s1" type="password" minlength="6" required autocomplete="new-password"></label>
        <label class="campo"><span>Repita a nova senha</span><input name="s2" type="password" minlength="6" required autocomplete="new-password"></label>
        <button class="btn btn-pri btn-bloco">Salvar nova senha</button>
        ${voluntaria ? '<button type="button" class="btn btn-bloco" id="cancelar-senha">Cancelar</button>' : ''}
      </form>
    </section>`;
  const f = $app.querySelector('#f-senha');
  f.s1.focus();
  $app.querySelector('#cancelar-senha')?.addEventListener('click', () => rota());
  f.onsubmit = async e => {
    e.preventDefault();
    if (f.s1.value !== f.s2.value) { f.s2.classList.add('erro'); return toast('As duas senhas não são iguais.', 'erro'); }
    const btn = f.querySelector('.btn-pri'); btn.disabled = true;
    try {
      await store.alterarMinhaSenha(f.s1.value);
      modoRecuperacao = false;
      me = await store.perfil();
      toast('Senha alterada.');
      rota();
    } catch (err) { toast(err.message, 'erro'); btn.disabled = false; }
  };
}

function senhaProvisoria() {
  const letras = 'abcdefghjkmnpqrstuvwxyz', nums = '23456789';
  const r = s => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  return 'Ressig-' + Array.from({ length: 4 }, () => r(letras)).join('') + Array.from({ length: 3 }, () => r(nums)).join('');
}

function navData(data) {
  return `<div class="nav-data">
    <button class="btn btn-ic" data-dia="-1" aria-label="Dia anterior">‹</button>
    <input type="date" class="inp-data" value="${data}" aria-label="Data">
    <button class="btn btn-ic" data-dia="1" aria-label="Próximo dia">›</button>
    ${data !== hoje() ? '<button class="btn btn-sm" data-hoje>Hoje</button>' : ''}
  </div>
  <p class="dia-semana">${esc(diaSemana(data))}</p>`;
}
function ligarNavData(data, onMudar) {
  $app.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => onMudar(addDias(data, +b.dataset.dia)));
  $app.querySelector('[data-hoje]')?.addEventListener('click', () => onMudar(hoje()));
  $app.querySelector('.inp-data').onchange = e => e.target.value && onMudar(e.target.value);
}

// ------------------------------------------------------------------ login
async function viewLogin() {
  const demoUsers = store.demo ? await store.listarPerfis() : [];
  $app.innerHTML = `
    <section class="cartao login">
      <img class="logo-login" src="assets/logo.jpg" alt="Instituto Ressignificar — Desenvolvimento humano, inclusão, neurociência e saúde mental">
      <h1>Entrar</h1>
      ${store.demo ? `
        <p class="sutil">Demonstração: escolha um usuário de exemplo (sem senha).</p>
        <div class="lista-demo">${demoUsers.map(p => `
          <button class="btn btn-bloco" data-demo="${p.id}"><strong>${esc(p.nome)}</strong>
          <small>${p.papel === 'recepcao' ? 'Recepção' : 'Terapeuta'}${p.ativo ? '' : ' · aguardando liberação'}</small></button>`).join('')}
        </div>` : ''}
      <div class="seg" role="tablist">
        <button class="seg-b ativo" data-modo="entrar">Entrar</button>
        <button class="seg-b" data-modo="criar">Criar conta</button>
      </div>
      <form id="f-login" class="form">
        <label class="campo campo-nome" hidden><span>Nome completo</span><input name="nome" autocomplete="name"></label>
        <label class="campo"><span>E-mail</span><input name="email" type="email" required autocomplete="email"></label>
        ${store.demo ? '' : '<label class="campo"><span>Senha</span><input name="senha" type="password" required minlength="6" autocomplete="current-password"></label>'}
        <button class="btn btn-pri btn-bloco" type="submit">Entrar</button>
        <p class="sutil nota-criar" hidden>Depois de criar a conta, a recepção precisa liberar seu acesso.</p>
      </form>
      ${store.demo ? '' : '<button class="btn btn-link" id="esqueci">Esqueci minha senha</button>'}
      ${store.demo ? '<button class="btn btn-link" id="reset">Restaurar dados de exemplo</button>' : ''}
    </section>`;

  let modo = 'entrar';
  const form = $app.querySelector('#f-login');
  $app.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => {
    modo = b.dataset.modo;
    $app.querySelectorAll('[data-modo]').forEach(x => x.classList.toggle('ativo', x === b));
    form.querySelector('.campo-nome').hidden = modo !== 'criar';
    form.querySelector('.nota-criar').hidden = modo !== 'criar';
    form.nome.required = modo === 'criar';
    form.querySelector('[type=submit]').textContent = modo === 'criar' ? 'Criar conta' : 'Entrar';
    if (form.senha) form.senha.autocomplete = modo === 'criar' ? 'new-password' : 'current-password';
  });
  $app.querySelectorAll('[data-demo]').forEach(b => b.onclick = async () => {
    await store.entrarComo(b.dataset.demo); me = await store.perfil(); ir('');
  });
  $app.querySelector('#reset')?.addEventListener('click', async () => {
    if (await modal({ titulo: 'Restaurar dados de exemplo?', html: 'Tudo o que foi lançado nesta demonstração será apagado.', confirmar: 'Restaurar', perigo: true })) {
      await store.resetar(); viewLogin();
    }
  });
  $app.querySelector('#esqueci')?.addEventListener('click', async () => {
    const email = await modal({
      titulo: 'Esqueci minha senha',
      html: '<p>Enviaremos um link para você criar uma nova senha. Se o e-mail não chegar, peça à recepção para redefinir sua senha.</p>',
      campo: { tipo: 'email', label: 'Seu e-mail', valor: form.email.value, obrigatorio: true }, confirmar: 'Enviar link',
    });
    if (!email) return;
    try { await store.enviarLinkSenha(email); toast('Se o e-mail estiver cadastrado, o link chegará em instantes.'); }
    catch (err) { toast(err.message, 'erro'); }
  });
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      if (modo === 'criar') {
        const r = await store.cadastrar(form.nome.value.trim(), form.email.value, form.senha?.value);
        if (!r.sessao) { toast('Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.'); btn.disabled = false; return; }
      } else {
        await store.login(form.email.value, form.senha?.value);
      }
      me = await store.perfil(); ir('');
    } catch (err) { toast(err.message, 'erro'); btn.disabled = false; }
  };
}

function viewAguardando() {
  $app.innerHTML = `
    <section class="cartao login">
      <h1>Aguardando liberação</h1>
      <p>Olá, ${esc(me.nome)}. Sua conta foi criada, mas a recepção ainda precisa liberar o acesso.</p>
      <button class="btn btn-pri" id="recheck">Verificar novamente</button>
    </section>`;
  $app.querySelector('#recheck').onclick = async () => { me = await store.perfil(); rota(); };
}

// ------------------------------------------------------------------ folha do dia
let F = null;           // estado da folha aberta
let criandoFolha = null;

async function viewFolha(p) {
  const data = p.d || hoje();
  let terapeutas = [me];
  let tid = me.id;
  if (ehRecepcao()) {
    terapeutas = (await store.listarPerfis()).filter(x => x.papel === 'terapeuta' && x.ativo);
    tid = p.t && terapeutas.some(x => x.id === p.t) ? p.t : terapeutas[0]?.id;
    if (!tid) { $app.innerHTML = '<div class="aviso">Nenhum terapeuta ativo. Libere os cadastros na aba Equipe.</div>'; return; }
  }
  const terapeuta = terapeutas.find(x => x.id === tid);
  const [folha, pacientes] = await Promise.all([store.obterFolha(tid, data), store.listarPacientes(tid)]);
  const [atends, alts] = folha ? await Promise.all([store.listarAtendimentos(folha.id), store.listarAlteracoes(folha.id)]) : [[], []];
  F = { data, tid, terapeuta, terapeutas, folha, pacientes, atends, alts, extras: [], justificativa: null };
  renderFolha();
}

function podeEditar() {
  const s = F.folha?.status || 'aberta';
  if (s === 'aberta') return true;
  if (s === 'conferida') return false;
  return !!F.justificativa;
}

// Grade da folha agrupada por período (Manhã 08–12, Tarde 13–17), respeitando o turno escolhido
function gradeDaFolha() {
  const turno = (F.folha?.turno || '').toLowerCase();
  const usados = [...F.atends.map(a => a.horario), ...F.extras];
  const grupos = C.HORARIOS.periodos.map(p => {
    const mostraBase = !turno || turno.includes('e tarde') || turno === p.nome.toLowerCase();
    const dentro = h => paraMin(h) >= paraMin(p.inicio) && paraMin(h) < paraMin(p.fim);
    const horas = new Set([...(mostraBase ? gerarHorarios(p, C.HORARIOS.intervaloMin) : []), ...usados.filter(dentro)]);
    return { nome: p.nome, rotulo: `${p.inicio.replace(':00', 'h')}–${p.fim.replace(':00', 'h')}`, horas: [...horas].sort() };
  });
  const foraDaGrade = usados.filter(h => !grupos.some(g => g.horas.includes(h)));
  if (foraDaGrade.length) grupos.push({ nome: 'Outros horários', rotulo: '', horas: [...new Set(foraDaGrade)].sort() });
  return grupos.filter(g => g.horas.length);
}
function horariosDaFolha() { return gradeDaFolha().flatMap(g => g.horas); }

function renderFolha() {
  const { folha, terapeuta, data } = F;
  const status = folha?.status || 'aberta';
  const ed = podeEditar();
  const dis = ed ? '' : 'disabled';
  const ativos = F.pacientes.filter(p => p.ativo);

  $app.innerHTML = `
    <section class="folha ${ed ? '' : 'travada'}">
      <div class="folha-cab cartao">
        <div class="folha-titulo">
          <h1>Controle diário de atendimentos</h1>
          <span class="selo selo-${status}">${FOLHA_LABEL[status]}</span>
        </div>
        ${navData(data)}
        <div class="grade-cab">
          ${ehRecepcao() ? `<label class="campo"><span>Terapeuta</span>
            <select id="sel-terapeuta">${F.terapeutas.map(t => `<option value="${t.id}" ${t.id === F.tid ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>`
            : `<div class="campo"><span>Terapeuta</span><strong>${esc(terapeuta.nome)}</strong></div>`}
          <label class="campo"><span>Turno</span><select data-cab="turno" ${dis}>${TURNOS.map(t => `<option ${(folha?.turno || '') === t ? 'selected' : ''} value="${t}">${t || '—'}</option>`).join('')}</select></label>
          <label class="campo"><span>Especialidade</span><input data-cab="especialidade" value="${esc(folha?.especialidade ?? terapeuta.especialidade ?? '')}" ${dis}></label>
          <label class="campo"><span>Unidade</span><input data-cab="unidade" value="${esc(folha?.unidade ?? terapeuta.unidade ?? '')}" ${dis}></label>
        </div>
        ${bannerStatus()}
      </div>

      <datalist id="lista-pacientes">${ativos.map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>

      <div class="horarios">
        ${gradeDaFolha().map(g => `<div class="periodo-cab"><strong>${esc(g.nome)}</strong>${g.rotulo ? `<span>${g.rotulo}</span>` : ''}</div>
          ${g.horas.map(h => slotHTML(h, ed)).join('')}`).join('')}
      </div>
      ${ed ? '<button class="btn btn-tracejado btn-bloco" id="add-horario">+ Outro horário</button>' : ''}

      <div class="cartao" id="resumo"></div>
      <div class="cartao acoes-folha">${acoesHTML()}</div>
      <div id="historico">${historicoHTML()}</div>
    </section>
    ${impressaoHTML()}`;

  atualizarResumo();
  ligarFolha();
}

function historicoHTML() {
  if (!F.alts.length) return '';
  return `<details class="cartao historico"><summary>Alterações registradas (${F.alts.length})</summary>
    <ul>${F.alts.map(a => `<li><time>${fmtDataHora(a.em)}</time> <strong>${esc(a.usuario_nome)}</strong>: ${esc(a.descricao)}<br><small>Justificativa: ${esc(a.justificativa)}</small></li>`).join('')}</ul></details>`;
}

function bannerStatus() {
  const f = F.folha;
  if (!f || f.status === 'aberta') return '';
  if (f.status === 'enviada') {
    return `<div class="aviso aviso-info">Assinada e enviada em ${fmtDataHora(f.enviada_em)}.
      ${F.justificativa ? `<br><strong>Edição liberada.</strong> Justificativa: “${esc(F.justificativa)}”. Cada mudança fica registrada.`
        : '<br>Para alterar, registre uma justificativa.'}</div>`;
  }
  return `<div class="aviso aviso-ok">Conferida por ${esc(f.conferida_por_nome || 'recepção')} em ${fmtDataHora(f.conferida_em)}. A folha está fechada.</div>`;
}

function slotHTML(h, ed) {
  const itens = F.atends.filter(a => a.horario === h);
  return `<div class="slot ${itens.length ? '' : 'vazio'}">
    <div class="slot-hora">${h}</div>
    <div class="slot-corpo">
      ${itens.map(a => cardHTML(a, ed)).join('')}
      ${ed && itens.length < C.MAX_PACIENTES_POR_HORARIO
        ? `<button class="btn btn-add" data-add="${h}">+ Paciente${itens.length ? ` <small>(${itens.length === 1 ? 'dupla' : 'trio'})</small>` : ''}</button>`
        : (itens.length ? '' : '<span class="sutil">—</span>')}
    </div>
  </div>`;
}

function cardHTML(a, ed) {
  const dis = ed ? '' : 'disabled';
  return `<div class="card-at" data-card="${a.id}" data-status="${a.status}">
    <div class="card-linha">
      <input class="inp-paciente" list="lista-pacientes" placeholder="Nome do paciente" value="${esc(a.paciente_nome)}" data-campo="paciente" data-id="${a.id}" ${dis} aria-label="Paciente">
      ${ed ? `<button class="btn btn-ic btn-remover" data-del="${a.id}" aria-label="Remover">×</button>` : ''}
    </div>
    <div class="status-grupo" role="group" aria-label="Situação">
      ${STATUS.map(([k, t]) => `<button class="st st-${k}" data-st="${k}" data-id="${a.id}" ${dis} aria-pressed="${a.status === k}">${t}</button>`).join('')}
    </div>
    <div class="card-linha card-extra">
      <label class="chk"><input type="checkbox" data-campo="reposicao" data-id="${a.id}" ${a.reposicao ? 'checked' : ''} ${dis}> Reposição</label>
      <label class="qtde"><span>Valor/Qtde</span><input type="number" min="0" step="0.5" inputmode="decimal" value="${esc(a.qtde)}" data-campo="qtde" data-id="${a.id}" ${dis}></label>
    </div>
    <input class="inp-obs" placeholder="Observação" value="${esc(a.observacao)}" data-campo="observacao" data-id="${a.id}" ${dis} aria-label="Observação">
    <button type="button" class="btn btn-pront" data-pront="${a.id}">📋 Prontuário</button>
  </div>`;
}

function atualizarResumo() {
  const r = resumo(F.atends);
  const el = $app.querySelector('#resumo');
  if (!el) return;
  el.innerHTML = `<h2>Resumo do dia</h2>
    <div class="numeros">
      <div class="num num-realizado"><b>${r.realizado}</b><span>Realizados</span></div>
      <div class="num num-falta"><b>${r.falta}</b><span>Faltas</span></div>
      <div class="num num-cancelado"><b>${r.cancelado}</b><span>Cancelados</span></div>
      <div class="num"><b>${r.reposicao}</b><span>Reposições</span></div>
      <div class="num num-total"><b>${fmtNum(r.total)}</b><span>Total computado</span></div>
    </div>
    ${r.pendente ? `<p class="sutil">${r.pendente} atendimento(s) ainda sem marcação.</p>` : ''}`;
  const imp = document.getElementById('impressao');
  if (imp) imp.outerHTML = impressaoHTML();
}
const fmtNum = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function acoesHTML() {
  const s = F.folha?.status || 'aberta';
  const b = [];
  if (s === 'aberta' && !ehRecepcao()) b.push('<button class="btn btn-pri" id="enviar">Assinar e enviar à recepção</button>');
  if (s === 'enviada' && !F.justificativa) b.push('<button class="btn" id="liberar">Fazer alteração (com justificativa)</button>');
  if (ehRecepcao() && s !== 'conferida' && F.folha) b.push('<button class="btn btn-pri" id="conferir">Marcar como conferida</button>');
  if (ehRecepcao() && s === 'conferida') b.push('<button class="btn" id="reabrir">Reabrir folha</button>');
  b.push('<button class="btn" id="imprimir">Imprimir</button>');
  const assin = F.folha?.enviada_em ? `Assinatura do terapeuta: <strong>${esc(F.terapeuta.nome)}</strong> — ${fmtDataHora(F.folha.enviada_em)}` : 'Assinatura do terapeuta: pendente';
  const conf = F.folha?.conferida_em ? `Conferência recepção: <strong>${esc(F.folha.conferida_por_nome)}</strong> — ${fmtDataHora(F.folha.conferida_em)}` : 'Conferência recepção: pendente';
  return `<div class="assinaturas"><p>${assin}</p><p>${conf}</p></div><div class="botoes">${b.join('')}</div>`;
}

async function garantirFolha() {
  if (F.folha) return F.folha;
  criandoFolha ||= store.criarFolha({
    terapeuta_id: F.tid, data: F.data, turno: '',
    especialidade: F.terapeuta.especialidade || '', unidade: F.terapeuta.unidade || '',
  });
  try { F.folha = await criandoFolha; } finally { criandoFolha = null; }
  return F.folha;
}

async function registrar(descricao) {
  if (!F.folha || F.folha.status === 'aberta') return;
  await store.registrarAlteracao({ folha_id: F.folha.id, descricao, justificativa: F.justificativa || '' });
  F.alts = await store.listarAlteracoes(F.folha.id);
  const el = $app.querySelector('#historico');
  if (el) el.innerHTML = historicoHTML();
}

async function salvarAt(a, patch, desc) {
  try {
    Object.assign(a, await store.salvarAtendimento({ ...a, ...patch }));
    if (desc) await registrar(desc);
    atualizarResumo();
  } catch (e) { toast(e.message, 'erro'); }
}

function ligarFolha() {
  ligarNavData(F.data, d => ir('/folha', { d, t: ehRecepcao() ? F.tid : '' }));
  $app.querySelector('#sel-terapeuta')?.addEventListener('change', e => ir('/folha', { d: F.data, t: e.target.value }));

  // cabeçalho
  $app.querySelectorAll('[data-cab]').forEach(el => el.onchange = async () => {
    const campo = el.dataset.cab;
    try {
      const f = await garantirFolha();
      const antes = f[campo];
      F.folha = await store.atualizarFolha(f.id, { [campo]: el.value.trim() });
      await registrar(`${campo}: "${antes}" → "${el.value.trim()}"`);
    } catch (e) { toast(e.message, 'erro'); }
  });

  // situação (realizado / falta / cancelado)
  $app.querySelectorAll('[data-st]').forEach(btn => btn.onclick = async () => {
    const a = F.atends.find(x => x.id === btn.dataset.id);
    const novo = a.status === btn.dataset.st ? 'pendente' : btn.dataset.st;
    const antes = a.status;
    const card = btn.closest('.card-at');
    card.dataset.status = novo;
    card.querySelectorAll('[data-st]').forEach(b => b.setAttribute('aria-pressed', b.dataset.st === novo));
    await salvarAt(a, { status: novo }, `${a.horario} ${a.paciente_nome}: ${STATUS_LABEL[antes]} → ${STATUS_LABEL[novo]}`);
  });

  // campos de texto / número / checkbox
  $app.querySelectorAll('[data-campo]').forEach(el => el.onchange = async () => {
    const a = F.atends.find(x => x.id === el.dataset.id);
    const campo = el.dataset.campo;
    if (campo === 'paciente') return mudarPaciente(a, el.value);
    if (campo === 'reposicao') return salvarAt(a, { reposicao: el.checked }, `${a.horario} ${a.paciente_nome}: reposição ${el.checked ? 'marcada' : 'desmarcada'}`);
    if (campo === 'qtde') {
      const v = el.value === '' ? 0 : Number(el.value);
      return salvarAt(a, { qtde: v }, `${a.horario} ${a.paciente_nome}: valor/qtde ${a.qtde} → ${v}`);
    }
    if (campo === 'observacao') return salvarAt(a, { observacao: el.value.trim() }, `${a.horario} ${a.paciente_nome}: observação "${a.observacao}" → "${el.value.trim()}"`);
  });

  // adicionar / remover paciente no horário
  $app.querySelectorAll('[data-add]').forEach(btn => btn.onclick = async () => {
    try {
      const f = await garantirFolha();
      const novo = await store.salvarAtendimento({ folha_id: f.id, horario: btn.dataset.add, paciente_nome: '', status: 'pendente', reposicao: false, qtde: 1, observacao: '' });
      F.atends.push(novo);
      await registrar(`${novo.horario}: atendimento adicionado`);
      renderFolha();
      $app.querySelector(`[data-card="${novo.id}"] .inp-paciente`)?.focus();
    } catch (e) { toast(e.message, 'erro'); }
  });
  $app.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const a = F.atends.find(x => x.id === btn.dataset.del);
    if (a.paciente_nome && !await modal({ titulo: 'Remover atendimento?', html: `${esc(a.horario)} — ${esc(a.paciente_nome)}`, confirmar: 'Remover', perigo: true })) return;
    try {
      await store.excluirAtendimento(a.id);
      F.atends = F.atends.filter(x => x !== a);
      await registrar(`${a.horario} ${a.paciente_nome}: atendimento removido`);
      renderFolha();
    } catch (e) { toast(e.message, 'erro'); }
  });

  // prontuário do paciente (aparece quando o atendimento está "Realizado")
  $app.querySelectorAll('[data-pront]').forEach(btn => btn.onclick = () => {
    const a = F.atends.find(x => x.id === btn.dataset.pront);
    if (!a.paciente_id) return toast('Informe o nome do paciente antes de abrir o prontuário.', 'erro');
    ir('/prontuario', { t: F.tid, p: a.paciente_id, m: F.data.slice(0, 7), d: F.data });
  });

  $app.querySelector('#add-horario')?.addEventListener('click', async () => {
    const h = await modal({ titulo: 'Adicionar horário', campo: { tipo: 'time', label: 'Horário', obrigatorio: true }, confirmar: 'Adicionar' });
    if (h) { F.extras.push(h); renderFolha(); }
  });

  // ações da folha
  $app.querySelector('#enviar')?.addEventListener('click', async () => {
    const r = resumo(F.atends);
    const ok = await modal({
      titulo: 'Assinar e enviar à recepção?',
      html: `<p>${r.realizado} realizados · ${r.falta} faltas · ${r.cancelado} cancelados · ${r.reposicao} reposições · total ${fmtNum(r.total)}</p>
        ${r.pendente ? `<p class="aviso aviso-alerta">Ainda há ${r.pendente} atendimento(s) sem marcação.</p>` : ''}
        <p class="sutil">Depois de enviada, qualquer alteração precisará de justificativa.</p>`,
      confirmar: 'Assinar e enviar',
    });
    if (!ok) return;
    try {
      const f = await garantirFolha();
      F.folha = await store.atualizarFolha(f.id, { status: 'enviada', enviada_em: new Date().toISOString() });
      toast('Folha enviada à recepção.'); renderFolha();
    } catch (e) { toast(e.message, 'erro'); }
  });
  $app.querySelector('#liberar')?.addEventListener('click', async () => {
    const j = await modal({ titulo: 'Justificativa da alteração', campo: { tipo: 'textarea', label: 'Por que a folha precisa ser alterada?', obrigatorio: true }, confirmar: 'Liberar edição' });
    if (j) { F.justificativa = j; renderFolha(); }
  });
  $app.querySelector('#conferir')?.addEventListener('click', async () => {
    const r = resumo(F.atends);
    const aviso = F.folha.status === 'aberta' ? '<p class="aviso aviso-alerta">O terapeuta ainda não assinou/enviou esta folha.</p>' : '';
    if (!await modal({ titulo: 'Marcar como conferida?', html: `${aviso}<p>${r.realizado} realizados · total ${fmtNum(r.total)}. A folha ficará fechada para edição.</p>`, confirmar: 'Conferir' })) return;
    try {
      F.folha = await store.atualizarFolha(F.folha.id, { status: 'conferida', conferida_em: new Date().toISOString(), conferida_por: me.id, conferida_por_nome: me.nome });
      F.justificativa = null; toast('Folha conferida.'); renderFolha();
    } catch (e) { toast(e.message, 'erro'); }
  });
  $app.querySelector('#reabrir')?.addEventListener('click', async () => {
    const j = await modal({ titulo: 'Reabrir folha conferida', campo: { tipo: 'textarea', label: 'Justificativa', obrigatorio: true }, confirmar: 'Reabrir' });
    if (!j) return;
    try {
      F.folha = await store.atualizarFolha(F.folha.id, { status: 'enviada', conferida_em: null, conferida_por: null, conferida_por_nome: '' });
      F.justificativa = j;
      await registrar('Folha reaberta após conferência');
      renderFolha();
    } catch (e) { toast(e.message, 'erro'); }
  });
  $app.querySelector('#imprimir')?.addEventListener('click', () => window.print());
}

async function mudarPaciente(a, valor) {
  const nome = valor.trim().replace(/\s+/g, ' ');
  const antes = a.paciente_nome;
  if (nome === antes) return;
  try {
    let pac = nome && F.pacientes.find(p => p.nome.toLowerCase() === nome.toLowerCase());
    if (nome && !pac) { // paciente novo: entra na lista do terapeuta
      pac = await store.salvarPaciente({ terapeuta_id: F.tid, nome, ativo: true });
      F.pacientes.push(pac);
      $app.querySelector('#lista-pacientes').insertAdjacentHTML('beforeend', `<option value="${esc(pac.nome)}">`);
    }
    await salvarAt(a, { paciente_nome: pac ? pac.nome : '', paciente_id: pac?.id || null }, `${a.horario}: paciente "${antes}" → "${nome}"`);
  } catch (e) { toast(e.message, 'erro'); }
}

function impressaoHTML() {
  if (!F) return '';
  const r = resumo(F.atends);
  const marca = v => (v ? '☒' : '☐');
  const linhas = horariosDaFolha().flatMap(h => {
    const it = F.atends.filter(a => a.horario === h);
    if (!it.length) return [`<tr><td>${h}</td><td></td><td>☐</td><td>☐</td><td>☐</td><td></td><td></td></tr>`];
    return it.map(a => `<tr><td>${h}</td><td>${esc(a.paciente_nome)}${a.reposicao ? ' (reposição)' : ''}</td>
      <td>${marca(a.status === 'realizado')}</td><td>${marca(a.status === 'falta')}</td><td>${marca(a.status === 'cancelado')}</td>
      <td>${esc(a.qtde)}</td><td>${esc(a.observacao)}</td></tr>`);
  }).join('');
  const f = F.folha || {};
  return `<div id="impressao" class="so-impressao">
    <p style="text-align:center;letter-spacing:.3em;color:#c09636;margin:0">INSTITUTO RESSIGNIFICAR</p>
    <h1>Controle diário de atendimentos — Terapeuta</h1>
    ${C.NOME_CLINICA ? `<p>${esc(C.NOME_CLINICA)}</p>` : ''}
    <table class="imp-cab"><tr><td><b>Terapeuta:</b> ${esc(F.terapeuta.nome)}</td><td><b>Especialidade:</b> ${esc(f.especialidade ?? F.terapeuta.especialidade ?? '')}</td><td><b>Data:</b> ${fmtData(F.data)}</td></tr>
    <tr><td><b>Turno:</b> ${esc(f.turno || '')}</td><td colspan="2"><b>Unidade:</b> ${esc(f.unidade ?? F.terapeuta.unidade ?? '')}</td></tr></table>
    <table class="imp-tab"><thead><tr><th>Horário</th><th>Paciente</th><th>Realizado</th><th>Falta</th><th>Cancelado</th><th>Valor/Qtde</th><th>Observação</th></tr></thead><tbody>${linhas}</tbody></table>
    <table class="imp-cab"><tr><td><b>Realizados:</b> ${r.realizado}</td><td><b>Faltas:</b> ${r.falta}</td><td><b>Cancelados:</b> ${r.cancelado}</td><td><b>Reposições:</b> ${r.reposicao}</td><td><b>Total computado:</b> ${fmtNum(r.total)}</td></tr></table>
    <p class="imp-assin">Assinatura do terapeuta: ${f.enviada_em ? `${esc(F.terapeuta.nome)} — ${fmtDataHora(f.enviada_em)}` : '______________________'}
    &nbsp;&nbsp; Conferência recepção: ${f.conferida_em ? `${esc(f.conferida_por_nome)} — ${fmtDataHora(f.conferida_em)}` : '______________________'}</p>
  </div>`;
}

// ------------------------------------------------------------------ pacientes
async function viewPacientes(p) {
  let tid = me.id; let terapeutas = [];
  if (ehRecepcao()) {
    terapeutas = (await store.listarPerfis()).filter(x => x.papel === 'terapeuta' && x.ativo);
    tid = p.t && terapeutas.some(x => x.id === p.t) ? p.t : terapeutas[0]?.id;
    if (!tid) { $app.innerHTML = '<div class="aviso">Nenhum terapeuta ativo.</div>'; return; }
  }
  const lista = await store.listarPacientes(tid);
  const ativos = lista.filter(x => x.ativo), inativos = lista.filter(x => !x.ativo);
  const linha = x => `<li class="pac ${x.ativo ? '' : 'inativo'}">
      <input value="${esc(x.nome)}" data-renomear="${x.id}" aria-label="Nome do paciente">
      <button class="btn btn-sm" data-ativo="${x.id}">${x.ativo ? 'Arquivar' : 'Reativar'}</button></li>`;

  $app.innerHTML = `<section class="cartao">
    <h1>${ehRecepcao() ? 'Pacientes por terapeuta' : 'Meus pacientes'}</h1>
    ${ehRecepcao() ? `<label class="campo"><span>Terapeuta</span><select id="sel-t">${terapeutas.map(t => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : ''}
    <form id="f-pac" class="linha-form"><input name="nome" placeholder="Nome do novo paciente" required aria-label="Nome do novo paciente"><button class="btn btn-pri">Adicionar</button></form>
    <p class="sutil">Pacientes digitados na folha do dia também entram aqui automaticamente.</p>
    <ul class="lista-pac">${ativos.map(linha).join('') || '<li class="sutil">Nenhum paciente cadastrado.</li>'}</ul>
    ${inativos.length ? `<details><summary>Arquivados (${inativos.length})</summary><ul class="lista-pac">${inativos.map(linha).join('')}</ul></details>` : ''}
  </section>`;

  const recarregar = () => viewPacientes({ t: tid });
  $app.querySelector('#sel-t')?.addEventListener('change', e => ir('/pacientes', { t: e.target.value }));
  $app.querySelector('#f-pac').onsubmit = async e => {
    e.preventDefault();
    const nome = e.target.nome.value.trim().replace(/\s+/g, ' ');
    if (lista.some(x => x.nome.toLowerCase() === nome.toLowerCase())) return toast('Este paciente já está na lista.', 'erro');
    try { await store.salvarPaciente({ terapeuta_id: tid, nome, ativo: true }); toast('Paciente adicionado.'); recarregar(); }
    catch (err) { toast(err.message, 'erro'); }
  };
  $app.querySelectorAll('[data-renomear]').forEach(inp => inp.onchange = async () => {
    const pac = lista.find(x => x.id === inp.dataset.renomear);
    const nome = inp.value.trim();
    if (!nome) { inp.value = pac.nome; return; }
    try { await store.salvarPaciente({ ...pac, nome }); pac.nome = nome; toast('Nome atualizado.'); } catch (err) { toast(err.message, 'erro'); }
  });
  $app.querySelectorAll('[data-ativo]').forEach(b => b.onclick = async () => {
    const pac = lista.find(x => x.id === b.dataset.ativo);
    try { await store.salvarPaciente({ ...pac, ativo: !pac.ativo }); recarregar(); } catch (err) { toast(err.message, 'erro'); }
  });
}

// ------------------------------------------------------------------ recepção (conferência do dia)
async function viewRecepcao(p) {
  const data = p.d || hoje();
  const [perfis, folhas, rows] = await Promise.all([store.listarPerfis(), store.listarFolhasPeriodo(data, data, null), store.relatorio(data, data, null)]);
  const terapeutas = perfis.filter(x => x.papel === 'terapeuta' && x.ativo);
  const pendentesCadastro = perfis.filter(x => !x.ativo).length;
  const tot = resumo(rows);

  const linhas = terapeutas.map(t => {
    const f = folhas.find(x => x.terapeuta_id === t.id);
    const r = resumo(rows.filter(x => x.terapeuta_id === t.id));
    const st = f?.status;
    return `<tr>
      <td data-l="Terapeuta"><strong>${esc(t.nome)}</strong><small>${esc(f?.especialidade || t.especialidade || '')}</small></td>
      <td data-l="Situação">${st ? `<span class="selo selo-${st}">${FOLHA_LABEL[st]}</span>` : '<span class="selo">Sem folha</span>'}</td>
      <td data-l="Realizados" class="n">${r.realizado}</td><td data-l="Faltas" class="n">${r.falta}</td>
      <td data-l="Cancelados" class="n">${r.cancelado}</td><td data-l="Reposições" class="n">${r.reposicao}</td>
      <td data-l="Total" class="n"><strong>${fmtNum(r.total)}</strong></td>
      <td><a class="btn btn-sm" href="#/folha?d=${data}&t=${t.id}">Abrir folha</a></td></tr>`;
  }).join('');

  $app.innerHTML = `<section class="cartao">
    <h1>Conferência do dia</h1>
    ${navData(data)}
    ${pendentesCadastro ? `<div class="aviso aviso-alerta">${pendentesCadastro} cadastro(s) aguardando liberação. <a href="#/equipe">Ver equipe</a></div>` : ''}
    <div class="numeros">
      <div class="num num-realizado"><b>${tot.realizado}</b><span>Realizados</span></div>
      <div class="num num-falta"><b>${tot.falta}</b><span>Faltas</span></div>
      <div class="num num-cancelado"><b>${tot.cancelado}</b><span>Cancelados</span></div>
      <div class="num num-total"><b>${fmtNum(tot.total)}</b><span>Total computado</span></div>
    </div>
    <div class="tabela-wrap"><table class="tabela resp">
      <thead><tr><th>Terapeuta</th><th>Situação</th><th>Realiz.</th><th>Faltas</th><th>Canc.</th><th>Repos.</th><th>Total</th><th></th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="8" class="sutil">Nenhum terapeuta ativo.</td></tr>'}</tbody>
    </table></div>
  </section>`;
  ligarNavData(data, d => ir('/recepcao', { d }));
}

// ------------------------------------------------------------------ relatório
async function viewRelatorio(p) {
  const inicio = p.i || inicioMes(), fim = p.f || hoje();
  const perfis = ehRecepcao() ? (await store.listarPerfis()).filter(x => x.papel === 'terapeuta') : [me];
  const tid = ehRecepcao() ? (p.t || '') : me.id;
  const nomes = Object.fromEntries(perfis.map(x => [x.id, x.nome]));
  const rows = (await store.relatorio(inicio, fim, tid || null))
    .sort((a, b) => a.data.localeCompare(b.data) || a.horario.localeCompare(b.horario));

  const agrupar = chave => {
    const m = new Map();
    for (const r of rows) { const k = chave(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return [...m].map(([k, lst]) => [k, resumo(lst)]).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  };
  const tabelaResumo = (titulo, grupos) => `<h2>${titulo}</h2><div class="tabela-wrap"><table class="tabela resp">
    <thead><tr><th>${titulo.replace('Por ', '')}</th><th>Realiz.</th><th>Faltas</th><th>Canc.</th><th>Repos.</th><th>Total</th></tr></thead>
    <tbody>${grupos.map(([k, r]) => `<tr><td data-l="">${esc(k || '(sem nome)')}</td><td data-l="Realizados" class="n">${r.realizado}</td><td data-l="Faltas" class="n">${r.falta}</td><td data-l="Cancelados" class="n">${r.cancelado}</td><td data-l="Reposições" class="n">${r.reposicao}</td><td data-l="Total" class="n"><strong>${fmtNum(r.total)}</strong></td></tr>`).join('') || '<tr><td colspan="6" class="sutil">Sem atendimentos no período.</td></tr>'}</tbody>
  </table></div>`;
  const tot = resumo(rows);

  $app.innerHTML = `<section class="cartao">
    <h1>Relatório</h1>
    <form id="f-rel" class="grade-cab">
      <label class="campo"><span>De</span><input type="date" name="i" value="${inicio}" required></label>
      <label class="campo"><span>Até</span><input type="date" name="f" value="${fim}" required></label>
      ${ehRecepcao() ? `<label class="campo"><span>Terapeuta</span><select name="t"><option value="">Todos</option>${perfis.map(t => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : ''}
      <div class="campo campo-botoes"><button class="btn btn-pri">Atualizar</button><button type="button" class="btn" id="csv" ${rows.length ? '' : 'disabled'}>Exportar planilha (CSV)</button></div>
    </form>
    <div class="numeros">
      <div class="num num-realizado"><b>${tot.realizado}</b><span>Realizados</span></div>
      <div class="num num-falta"><b>${tot.falta}</b><span>Faltas</span></div>
      <div class="num num-cancelado"><b>${tot.cancelado}</b><span>Cancelados</span></div>
      <div class="num"><b>${tot.reposicao}</b><span>Reposições</span></div>
      <div class="num num-total"><b>${fmtNum(tot.total)}</b><span>Total computado</span></div>
    </div>
    ${ehRecepcao() && !tid ? tabelaResumo('Por terapeuta', agrupar(r => nomes[r.terapeuta_id] || '?')) : ''}
    ${tabelaResumo('Por paciente', agrupar(r => (ehRecepcao() && !tid ? `${r.paciente_nome} — ${nomes[r.terapeuta_id] || '?'}` : r.paciente_nome)))}
  </section>`;

  $app.querySelector('#f-rel').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    ir('/relatorio', { i: fd.get('i'), f: fd.get('f'), t: fd.get('t') || '' });
  };
  $app.querySelector('#csv').onclick = () => baixarCSV(`atendimentos_${inicio}_a_${fim}.csv`, [
    ['Data', 'Terapeuta', 'Horário', 'Paciente', 'Situação', 'Reposição', 'Valor/Qtde', 'Observação'],
    ...rows.map(r => [fmtData(r.data), nomes[r.terapeuta_id] || '', r.horario, r.paciente_nome, STATUS_LABEL[r.status], r.reposicao ? 'Sim' : 'Não', String(r.qtde).replace('.', ','), r.observacao]),
  ]);
}

// ------------------------------------------------------------------ equipe (recepção)
async function viewEquipe() {
  const perfis = await store.listarPerfis();
  const ordenados = [...perfis.filter(x => !x.ativo), ...perfis.filter(x => x.ativo)];
  $app.innerHTML = `<section class="cartao">
    <h1>Equipe</h1>
    <p class="sutil">Quem cria conta entra como terapeuta <strong>aguardando liberação</strong>. Libere aqui e ajuste especialidade e unidade.
      A especialidade define o modelo de prontuário da terapeuta.</p>
    <datalist id="lista-especialidades">${ESPECIALIDADES.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
    <div class="equipe">${ordenados.map(x => `
      <div class="membro ${x.ativo ? '' : 'pendente'}" data-id="${x.id}">
        <div class="membro-topo"><strong>${esc(x.nome)}</strong><small>${esc(x.email || '')}</small>
          ${x.ativo ? '' : '<span class="selo selo-enviada">Aguardando liberação</span>'}
          ${x.trocar_senha ? '<span class="selo selo-aberta">Senha provisória</span>' : ''}</div>
        <div class="grade-cab">
          <label class="campo"><span>Nome</span><input data-f="nome" value="${esc(x.nome)}"></label>
          <label class="campo"><span>Papel</span><select data-f="papel" ${x.id === me.id ? 'disabled' : ''}>
            <option value="terapeuta" ${x.papel === 'terapeuta' ? 'selected' : ''}>Terapeuta</option>
            <option value="recepcao" ${x.papel === 'recepcao' ? 'selected' : ''}>Recepção</option></select></label>
          <label class="campo"><span>Especialidade</span><input data-f="especialidade" list="lista-especialidades" value="${esc(x.especialidade)}"></label>
          <label class="campo"><span>Unidade</span><input data-f="unidade" value="${esc(x.unidade)}"></label>
        </div>
        ${x.id === me.id ? '' : `<div class="botoes">
          <button class="btn ${x.ativo ? '' : 'btn-pri'}" data-toggle>${x.ativo ? 'Bloquear acesso' : 'Liberar acesso'}</button>
          ${x.papel === 'terapeuta' ? `<button class="btn" data-senha>Redefinir senha</button>
            ${store.demo || !x.email ? '' : '<button class="btn" data-link>Enviar link por e-mail</button>'}` : ''}
        </div>`}
      </div>`).join('')}</div>
  </section>`;

  $app.querySelectorAll('.membro').forEach(card => {
    const id = card.dataset.id;
    const x = perfis.find(p => p.id === id);
    card.querySelectorAll('[data-f]').forEach(el => el.onchange = async () => {
      try { await store.atualizarPerfil(id, { [el.dataset.f]: el.value.trim() }); toast('Salvo.'); } catch (e) { toast(e.message, 'erro'); }
    });
    card.querySelector('[data-toggle]')?.addEventListener('click', async () => {
      if (x.ativo && !await modal({ titulo: `Bloquear ${x.nome}?`, html: 'A pessoa não conseguirá mais entrar. Os registros dela são mantidos.', confirmar: 'Bloquear', perigo: true })) return;
      try { await store.atualizarPerfil(id, { ativo: !x.ativo }); viewEquipe(); } catch (e) { toast(e.message, 'erro'); }
    });
    card.querySelector('[data-senha]')?.addEventListener('click', async () => {
      const senha = await modal({
        titulo: `Redefinir senha de ${x.nome}`,
        html: '<p>Defina uma senha provisória e passe para a pessoa. No próximo login, ela terá que criar a própria senha.</p>',
        campo: { tipo: 'text', label: 'Senha provisória (mínimo 6 caracteres)', valor: senhaProvisoria(), obrigatorio: true },
        confirmar: 'Redefinir senha',
      });
      if (!senha) return;
      if (senha.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres.', 'erro');
      try {
        await store.redefinirSenha(id, senha);
        await modal({
          titulo: 'Senha redefinida',
          html: `<p>Passe estes dados para <strong>${esc(x.nome)}</strong>:</p>
            <p class="senha-mostrar">E-mail: <strong>${esc(x.email || '')}</strong><br>Senha provisória: <code>${esc(senha)}</code></p>
            <p class="sutil">Ao entrar, a pessoa será obrigada a criar uma nova senha.</p>`,
          confirmar: 'Pronto', cancelar: null,
        });
        viewEquipe();
      } catch (e) { toast(e.message, 'erro'); }
    });
    card.querySelector('[data-link]')?.addEventListener('click', async () => {
      if (!await modal({ titulo: 'Enviar link de redefinição?', html: `Um e-mail será enviado para <strong>${esc(x.email)}</strong> com um link para criar nova senha.`, confirmar: 'Enviar' })) return;
      try { await store.enviarLinkSenha(x.email); toast('Link enviado.'); } catch (e) { toast(e.message, 'erro'); }
    });
  });
}
