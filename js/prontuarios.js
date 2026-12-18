// Prontuários mensais por paciente, nos 5 modelos do Instituto.
// Um prontuário = terapeuta + paciente + mês + modelo; cada sessão realizada vira um registro.
import { esc, hoje, fmtData, diaSemana, toast, modal, mesAtual, nomeMes } from './util.js';

const DESCRICAO_LIVRE = 'Descrição objetiva do atendimento; Resposta do paciente; Ajustes realizados.';

export const TIPOS = {
  fono: {
    titulo: 'PRONTUÁRIO FONOAUDIOLÓGICO', nome: 'Prontuário fonoaudiológico', especialidade: 'Fonoaudiologia',
    testes: true, obsClinica: 'depois', grupos: [], descricaoLabel: DESCRICAO_LIVRE,
  },
  psico: {
    titulo: 'PRONTUÁRIO PSICOLÓGICO', nome: 'Prontuário psicológico', especialidade: 'Psicologia',
    testes: true, obsClinica: 'antes', grupos: [], descricaoLabel: DESCRICAO_LIVRE,
  },
  musico: {
    titulo: 'PRONTUÁRIO MUSICOTERAPIA', nome: 'Prontuário de musicoterapia', especialidade: 'Musicoterapia',
    testes: false, obsClinica: null, descricaoLabel: 'Observação (descrição)',
    grupos: [
      { id: 'respostas', titulo: 'Respostas musicais', itens: ['Interesse por sons', 'Preferências musicais', 'Reação a ritmos', 'Uso de instrumentos', 'Vocalizações / canto'] },
      { id: 'comportamento', titulo: 'Comportamento geral', itens: ['Participativo', 'Resistente', 'Agitado', 'Apático', 'Interage com o terapeuta'] },
    ],
  },
  psicomotor: {
    titulo: 'PRONTUÁRIO PSICOMOTOR', nome: 'Prontuário psicomotor', especialidade: 'Psicomotricidade',
    testes: false, obsClinica: null, descricaoLabel: 'Observação (descrição)',
    grupos: [
      { id: 'aspectos', titulo: 'Aspecto psicomotor', itens: ['Tônus muscular', 'Equilíbrio', 'Coordenação motora global', 'Coordenação motora fina', 'Esquema corporal', 'Organização espacial', 'Organização temporal', 'Praxia (planejamento motor)', 'Percepção'] },
    ],
  },
  psicopedagogico: {
    titulo: 'PRONTUÁRIO PSICOPEDAGÓGICO', nome: 'Prontuário psicopedagógico', especialidade: 'Psicopedagogia',
    testes: false, obsClinica: null, descricaoLabel: 'Observação (descrição)',
    objetivosOpcoes: ['Desenvolver consciência fonológica', 'Melhorar compreensão textual', 'Estimular raciocínio lógico-matemático', 'Fortalecer autoestima', 'Desenvolver autonomia nos estudos'],
    estilos: ['Visual', 'Auditivo', 'Cinestésico'],
    grupos: [
      { id: 'cognitivos', titulo: 'Aspectos cognitivos', itens: ['Atenção', 'Memória', 'Raciocínio lógico', 'Funções executivas'] },
      { id: 'linguagem', titulo: 'Linguagem e aprendizagem', itens: ['Leitura', 'Escrita', 'Interpretação de texto', 'Matemática'] },
    ],
  },
};
export const ESPECIALIDADES = Object.values(TIPOS).map(t => t.especialidade);

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function tipoDaEspecialidade(e) {
  const s = norm(e);
  if (s.includes('fono')) return 'fono';
  if (s.includes('music')) return 'musico';
  if (s.includes('psicomot')) return 'psicomotor';
  if (s.includes('psicoped')) return 'psicopedagogico';
  if (s.includes('psicol')) return 'psico';
  return null;
}

const pad = n => String(n).padStart(2, '0');
const addMes = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const ultimoDia = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(y, m, 0).getDate())}`; };
const diasDaSemana = datas => [...new Set(datas.map(d => diaSemana(d).split('-')[0]))].join(', ');
const sessoesRealizadas = (rows, pacienteId) =>
  [...new Set(rows.filter(r => r.paciente_id === pacienteId && r.status === 'realizado').map(r => r.data))].sort();

export function criarTelasProntuario({ $app, ir, getStore, getMe }) {
  const ehRecepcao = () => getMe()?.papel === 'recepcao';
  let P = null; // estado do prontuário aberto

  async function contexto(params) {
    const me = getMe();
    if (!ehRecepcao()) return { terapeutas: [me], tid: me.id };
    const terapeutas = (await getStore().listarPerfis()).filter(x => x.papel === 'terapeuta');
    const tid = params.t && terapeutas.some(x => x.id === params.t) ? params.t : terapeutas.find(x => x.ativo)?.id;
    return { terapeutas, tid };
  }

  const navMes = m => `<div class="nav-data">
      <button class="btn btn-ic" data-mes="-1" aria-label="Mês anterior">‹</button>
      <input type="month" class="inp-mes" value="${m}" aria-label="Mês">
      <button class="btn btn-ic" data-mes="1" aria-label="Próximo mês">›</button></div>
    <p class="dia-semana mes-nome">${esc(nomeMes(m))}</p>`;
  function ligarNavMes(m, cb) {
    $app.querySelectorAll('[data-mes]').forEach(b => b.onclick = () => cb(addMes(m, +b.dataset.mes)));
    $app.querySelector('.inp-mes').onchange = e => e.target.value && cb(e.target.value);
  }

  // ================================================================ lista do mês
  async function lista(params) {
    const store = getStore();
    const mes = /^\d{4}-\d{2}$/.test(params.m || '') ? params.m : mesAtual();
    const { terapeutas, tid } = await contexto(params);
    if (!tid) { $app.innerHTML = '<div class="aviso">Nenhum terapeuta ativo. Libere os cadastros na aba Equipe.</div>'; return; }
    const terapeuta = terapeutas.find(x => x.id === tid);
    const [pacientes, pronts, rows] = await Promise.all([
      store.listarPacientes(tid), store.listarProntuariosMes(mes, tid), store.relatorio(`${mes}-01`, ultimoDia(mes), tid),
    ]);
    const linhas = pacientes.map(p => {
      const dele = pronts.filter(x => x.paciente_id === p.id);
      const regs = new Set(dele.flatMap(x => x.prontuario_registros.map(r => r.data)));
      const sessoes = sessoesRealizadas(rows, p.id);
      return { p, sessoes, nRegs: dele.reduce((s, x) => s + x.prontuario_registros.length, 0), pend: sessoes.filter(d => !regs.has(d)), tem: dele.length > 0 };
    });
    const doMes = linhas.filter(l => l.sessoes.length || l.tem)
      .sort((a, b) => b.pend.length - a.pend.length || a.p.nome.localeCompare(b.p.nome, 'pt-BR'));
    const outros = linhas.filter(l => !l.sessoes.length && !l.tem && l.p.ativo);
    const totalPend = doMes.reduce((s, l) => s + l.pend.length, 0);
    const tipo = tipoDaEspecialidade(terapeuta.especialidade);
    const item = l => `<li class="pront-item">
        <div class="pront-item-txt"><strong>${esc(l.p.nome)}</strong>
          <small>${l.sessoes.length} sessão(ões) realizada(s) · ${l.nRegs} registro(s)</small></div>
        ${l.pend.length ? `<span class="selo selo-enviada">${l.pend.length} sem registro</span>` : l.sessoes.length ? '<span class="selo selo-conferida">Em dia</span>' : ''}
        <a class="btn btn-sm" href="#/prontuario?${new URLSearchParams({ t: tid, p: l.p.id, m: mes })}">Abrir</a></li>`;

    $app.innerHTML = `<section class="cartao">
      <h1>Prontuários</h1>
      ${navMes(mes)}
      ${ehRecepcao() ? `<label class="campo"><span>Terapeuta</span><select id="sel-t">${terapeutas.filter(t => t.ativo).map(t => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : ''}
      <p class="sutil">Modelo: <strong>${tipo ? esc(TIPOS[tipo].nome) : 'não definido'}</strong>
        ${tipo ? '' : ehRecepcao() ? '— defina a especialidade da terapeuta na aba Equipe.' : '— você poderá escolher ao abrir o prontuário.'}</p>
      ${totalPend ? `<div class="aviso aviso-alerta">${totalPend} sessão(ões) realizada(s) ainda sem registro no prontuário.</div>`
        : doMes.length ? '<div class="aviso aviso-ok">Todos os atendimentos realizados no mês têm registro.</div>' : ''}
      <ul class="lista-pront">${doMes.map(item).join('') || '<li class="sutil">Nenhum atendimento realizado neste mês.</li>'}</ul>
      ${outros.length ? `<details><summary>Outros pacientes (${outros.length})</summary><ul class="lista-pront">${outros.map(item).join('')}</ul></details>` : ''}
    </section>`;
    ligarNavMes(mes, m => ir('/prontuarios', { m, t: ehRecepcao() ? tid : '' }));
    $app.querySelector('#sel-t')?.addEventListener('change', e => ir('/prontuarios', { m: mes, t: e.target.value }));
  }

  // ================================================================ prontuário
  async function editor(params) {
    const store = getStore();
    const { terapeutas, tid } = await contexto(params);
    const terapeuta = terapeutas.find(x => x.id === tid);
    const mes = /^\d{4}-\d{2}$/.test(params.m || '') ? params.m : mesAtual();
    const paciente = terapeuta && (await store.listarPacientes(tid)).find(x => x.id === params.p);
    if (!paciente) { $app.innerHTML = '<div class="aviso aviso-erro">Paciente não encontrado. <a href="#/prontuarios">Voltar</a></div>'; return; }
    const tipo = TIPOS[params.tp] ? params.tp : tipoDaEspecialidade(terapeuta.especialidade);
    if (!tipo) return escolherTipo(params);
    const [pront, rows] = await Promise.all([
      store.obterProntuario(tid, paciente.id, mes, tipo), store.relatorio(`${mes}-01`, ultimoDia(mes), tid),
    ]);
    const registros = pront ? await store.listarRegistros(pront.id) : [];
    P = { tid, terapeuta, paciente, mes, tipo, pront, registros, sessoes: sessoesRealizadas(rows, paciente.id), params };
    render();
    const foco = params.d && P.registros.find(r => r.data === params.d);
    if (foco) rolarPara(foco.id);
    else if (params.d) $app.querySelector('.registrar-foco')?.scrollIntoView({ block: 'center' });
  }

  function escolherTipo(params) {
    if (ehRecepcao()) {
      $app.innerHTML = '<div class="aviso aviso-alerta">Esta terapeuta não tem especialidade definida. Defina na aba <a href="#/equipe">Equipe</a> para escolher o modelo de prontuário.</div>';
      return;
    }
    $app.innerHTML = `<section class="cartao login">
      <h1>Qual modelo de prontuário?</h1>
      <p class="sutil">Sua especialidade ainda não está definida. Escolha o modelo (a recepção pode fixar isso na aba Equipe).</p>
      <div class="lista-demo">${Object.entries(TIPOS).map(([k, t]) => `<button class="btn btn-bloco" data-tp="${k}"><strong>${esc(t.nome)}</strong><small>${esc(t.especialidade)}</small></button>`).join('')}</div>
    </section>`;
    $app.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => ir('/prontuario', { ...params, tp: b.dataset.tp }));
  }

  const chips = (escopo, grupo, itens, marcados = [], dis = '') => `<div class="chips">${itens.map(i => `
    <label class="chip"><input type="checkbox" data-${escopo}-grupo="${grupo}" value="${esc(i)}" ${marcados?.includes(i) ? 'checked' : ''} ${dis}><span>${esc(i)}</span></label>`).join('')}</div>`;

  const simNao = (key, label, v = {}, dis = '') => `<div class="simnao">
    <span class="simnao-label">${label}</span>
    <div class="chips">
      <label class="chip"><input type="radio" name="sn-${key}" data-sn="${key}" value="sim" ${v?.sim === true ? 'checked' : ''} ${dis}><span>Sim</span></label>
      <label class="chip"><input type="radio" name="sn-${key}" data-sn="${key}" value="nao" ${v?.sim === false ? 'checked' : ''} ${dis}><span>Não</span></label>
    </div>
    <input class="simnao-qual" data-sn-qual="${key}" placeholder="Qual?" value="${esc(v?.qual || '')}" ${dis} ${v?.sim === false ? 'hidden' : ''} aria-label="${label}: qual?">
  </div>`;

  function cab() { return P.pront?.cabecalho || { dia_atendimento: diasDaSemana(P.sessoes) }; }

  function registroHTML(r, ed) {
    const T = TIPOS[P.tipo]; const dis = ed ? '' : 'disabled';
    return `<div class="cartao registro" data-reg="${r.id}" id="reg-${r.id}">
      <div class="registro-cab">
        <label class="campo"><span>Data da sessão</span><input type="date" data-rf="data" value="${r.data}" min="${P.mes}-01" max="${ultimoDia(P.mes)}" ${dis}></label>
        <span class="sutil registro-dia">${esc(diaSemana(r.data))}</span>
        ${ed ? '<button class="btn btn-ic btn-remover" data-del-reg aria-label="Excluir registro">×</button>' : ''}
      </div>
      ${T.grupos.map(g => `<fieldset class="grupo-chk"><legend>${esc(g.titulo)}</legend>${chips('reg', g.id, g.itens, r.marcacoes?.[g.id], dis)}</fieldset>`).join('')}
      <label class="campo"><span>${esc(T.descricaoLabel)}</span><textarea rows="${T.grupos.length ? 3 : 5}" data-rf="descricao" ${dis}>${esc(r.descricao)}</textarea></label>
    </div>`;
  }

  function render() {
    const T = TIPOS[P.tipo]; const ed = !ehRecepcao(); const dis = ed ? '' : 'disabled';
    const c = cab();
    const regDatas = new Set(P.registros.map(r => r.data));
    const d = P.params.d;
    const voltar = d ? `#/folha?${new URLSearchParams({ d, ...(ehRecepcao() ? { t: P.tid } : {}) })}`
      : `#/prontuarios?${new URLSearchParams({ m: P.mes, ...(ehRecepcao() ? { t: P.tid } : {}) })}`;

    $app.innerHTML = `<section class="pront ${ed ? '' : 'travada'}">
      <div class="cartao">
        <div class="folha-titulo"><h1>${esc(T.nome)}</h1>${ed ? '' : '<span class="selo">Somente leitura</span>'}</div>
        ${navMes(P.mes)}
        <div class="grade-cab">
          <div class="campo"><span>Paciente</span><strong>${esc(P.paciente.nome)}</strong></div>
          <div class="campo"><span>Terapeuta</span><strong>${esc(P.terapeuta.nome)}</strong></div>
          ${ed ? `<label class="campo"><span>Modelo</span><select id="sel-tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${k === P.tipo ? 'selected' : ''}>${esc(t.especialidade)}</option>`).join('')}</select></label>` : ''}
          <label class="campo"><span>Dia de atendimento</span><input data-cab="dia_atendimento" value="${esc(c.dia_atendimento || '')}" placeholder="Ex.: segunda, quarta" ${dis}></label>
        </div>
        ${T.objetivosOpcoes ? `<fieldset class="grupo-chk"><legend>Objetivos terapêuticos</legend>${chips('cab', 'objetivos_marcados', T.objetivosOpcoes, c.objetivos_marcados, dis)}</fieldset>` : ''}
        <label class="campo"><span>${T.objetivosOpcoes ? 'Outros objetivos' : 'Objetivos terapêuticos'}</span><textarea rows="2" data-cab="objetivos" ${dis}>${esc(c.objetivos || '')}</textarea></label>
        ${T.estilos ? `<fieldset class="grupo-chk"><legend>Estilo de aprendizagem</legend>${chips('cab', 'estilo', T.estilos, c.estilo, dis)}</fieldset>` : ''}
        <h2>Instrumentos utilizados</h2>
        ${T.testes ? simNao('testes', 'Testes aplicados', c.testes, dis) : ''}
        ${simNao('protocolos', 'Protocolos', c.protocolos, dis)}
        ${T.obsClinica ? `<label class="campo"><span>Observação clínica</span><textarea rows="3" data-cab="observacao_clinica" ${dis}>${esc(c.observacao_clinica || '')}</textarea></label>` : ''}
      </div>

      <div class="cartao">
        <h2 style="margin-top:0">Sessões realizadas no mês</h2>
        ${d && !regDatas.has(d) && ed ? `<button class="btn btn-pri btn-bloco registrar-foco" data-ir-data="${d}">Registrar a sessão de ${fmtData(d)}</button>` : ''}
        ${P.sessoes.length ? `<div class="chips-sessoes">${P.sessoes.map(s => `<button class="chip-sessao ${regDatas.has(s) ? 'ok' : 'pend'}" data-ir-data="${s}" ${!regDatas.has(s) && !ed ? 'disabled' : ''}>
            ${fmtData(s).slice(0, 5)} ${regDatas.has(s) ? '✓' : '· sem registro'}</button>`).join('')}</div>
          <p class="sutil">Toque numa sessão para abrir ou criar o registro dela.</p>`
          : '<p class="sutil">Nenhum atendimento deste paciente marcado como realizado neste mês.</p>'}
      </div>

      <div id="registros">${P.registros.map(r => registroHTML(r, ed)).join('')}</div>
      ${ed ? '<button class="btn btn-tracejado btn-bloco" id="novo-reg">+ Novo registro</button>' : ''}

      <div class="cartao acoes-folha"><div class="botoes">
        <button class="btn btn-pri" id="imprimir-pront">Imprimir prontuário</button>
        <a class="btn" href="${voltar}">${d ? 'Voltar à folha' : 'Voltar'}</a>
      </div></div>
    </section>
    ${impressaoHTML()}`;
    ligar();
  }

  function atualizarImpressao() {
    const el = document.getElementById('impressao-pront');
    if (el) el.outerHTML = impressaoHTML();
  }
  function rolarPara(id) {
    const el = document.getElementById(`reg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el.classList.add('destaque'); setTimeout(() => el.classList.remove('destaque'), 1600);
  }

  async function garantirPront() {
    if (P.pront) return P.pront;
    P.pront = await getStore().criarProntuario({
      terapeuta_id: P.tid, paciente_id: P.paciente.id, paciente_nome: P.paciente.nome,
      mes: P.mes, tipo: P.tipo, cabecalho: { dia_atendimento: diasDaSemana(P.sessoes) },
    });
    return P.pront;
  }
  async function salvarCab(patch) {
    try {
      const p = await garantirPront();
      P.pront = await getStore().atualizarProntuario(p.id, { cabecalho: { ...p.cabecalho, ...patch } });
      atualizarImpressao();
    } catch (e) { toast(e.message, 'erro'); }
  }
  async function criarRegistro(data) {
    try {
      const p = await garantirPront();
      const r = await getStore().salvarRegistro({ prontuario_id: p.id, data, marcacoes: {}, descricao: '' });
      P.registros.push(r);
      P.registros.sort((a, b) => a.data.localeCompare(b.data));
      render();
      rolarPara(r.id);
      document.querySelector(`#reg-${r.id} textarea`)?.focus({ preventScroll: true });
    } catch (e) { toast(e.message, 'erro'); }
  }
  async function salvarReg(id, patch, rerender = false) {
    const r = P.registros.find(x => x.id === id);
    try {
      Object.assign(r, await getStore().salvarRegistro({ ...r, ...patch }));
      if (rerender) { P.registros.sort((a, b) => a.data.localeCompare(b.data)); render(); rolarPara(id); }
      else atualizarImpressao();
    } catch (e) { toast(e.message, 'erro'); }
  }

  function ligar() {
    const params = { t: P.tid, p: P.paciente.id, tp: P.params.tp || '' };
    ligarNavMes(P.mes, m => ir('/prontuario', { ...params, m }));
    $app.querySelector('#sel-tipo')?.addEventListener('change', e => ir('/prontuario', { ...params, m: P.mes, tp: e.target.value, d: P.params.d || '' }));

    // cabeçalho
    $app.querySelectorAll('[data-cab]').forEach(el => el.onchange = () => salvarCab({ [el.dataset.cab]: el.value.trim() }));
    $app.querySelectorAll('[data-cab-grupo]').forEach(el => el.onchange = () => {
      const g = el.dataset.cabGrupo;
      salvarCab({ [g]: [...$app.querySelectorAll(`[data-cab-grupo="${g}"]:checked`)].map(x => x.value) });
    });
    $app.querySelectorAll('[data-sn]').forEach(el => el.onchange = () => {
      const k = el.dataset.sn; const sim = el.value === 'sim';
      const qual = $app.querySelector(`[data-sn-qual="${k}"]`);
      qual.hidden = !sim; if (sim) qual.focus();
      salvarCab({ [k]: { ...(cab()[k] || {}), sim } });
    });
    $app.querySelectorAll('[data-sn-qual]').forEach(el => el.onchange = () => {
      const k = el.dataset.snQual;
      salvarCab({ [k]: { ...(cab()[k] || {}), sim: true, qual: el.value.trim() } });
    });

    // registros
    $app.querySelectorAll('[data-reg]').forEach(card => {
      const id = card.dataset.reg;
      card.querySelectorAll('[data-rf]').forEach(el => el.onchange = () => {
        if (el.dataset.rf === 'data') {
          if (!el.value) return;
          return salvarReg(id, { data: el.value }, true);
        }
        salvarReg(id, { descricao: el.value.trim() });
      });
      card.querySelectorAll('[data-reg-grupo]').forEach(el => el.onchange = () => {
        const r = P.registros.find(x => x.id === id); const g = el.dataset.regGrupo;
        const marcados = [...card.querySelectorAll(`[data-reg-grupo="${g}"]:checked`)].map(x => x.value);
        salvarReg(id, { marcacoes: { ...(r.marcacoes || {}), [g]: marcados } });
      });
      card.querySelector('[data-del-reg]')?.addEventListener('click', async () => {
        const r = P.registros.find(x => x.id === id);
        if (!await modal({ titulo: 'Excluir registro?', html: `Registro de ${fmtData(r.data)}. Esta ação não pode ser desfeita.`, confirmar: 'Excluir', perigo: true })) return;
        try { await getStore().excluirRegistro(id); P.registros = P.registros.filter(x => x.id !== id); render(); }
        catch (e) { toast(e.message, 'erro'); }
      });
    });

    $app.querySelectorAll('[data-ir-data]').forEach(b => b.onclick = () => {
      const r = P.registros.find(x => x.data === b.dataset.irData);
      if (r) rolarPara(r.id); else criarRegistro(b.dataset.irData);
    });
    $app.querySelector('#novo-reg')?.addEventListener('click', () => {
      const usadas = new Set(P.registros.map(r => r.data));
      const candidatos = [P.params.d, ...P.sessoes.filter(s => !usadas.has(s)), hoje()].filter(x => x && x.startsWith(P.mes) && !usadas.has(x));
      criarRegistro(candidatos[0] || hoje().startsWith(P.mes) && hoje() || `${P.mes}-01`);
    });
    $app.querySelector('#imprimir-pront').onclick = () => window.print();
  }

  // ================================================================ impressão (layout do modelo em Word)
  function impressaoHTML() {
    const T = TIPOS[P.tipo]; const c = cab();
    const x = b => (b ? 'X' : '&nbsp;&nbsp;');
    const sn = (v, label) => `<p><b>${label}:</b> ( ${x(v?.sim === true)} ) SIM – QUAL? <span class="imp-linha">${esc(v?.qual || '')}</span> &nbsp; ( ${x(v?.sim === false)} ) NÃO</p>`;
    const marc = (g, r) => g.itens.map(i => `( ${x(r.marcacoes?.[g.id]?.includes(i))} ) ${esc(i)}`).join('<br>');
    const br = s => esc(s).replace(/\n/g, '<br>');
    const obs = `<p><b>Observação clínica:</b> ${br(c.observacao_clinica || '')}</p>`;
    let corpo;
    if (!T.grupos.length) {
      corpo = `<p class="imp-sub">${esc(DESCRICAO_LIVRE)}</p>
        <table class="imp-tab"><thead><tr><th style="width:16%">DATA</th><th>DESCRIÇÃO</th></tr></thead><tbody>
        ${P.registros.map(r => `<tr><td>${fmtData(r.data)}</td><td>${br(r.descricao)}</td></tr>`).join('')}
        ${'<tr class="vazia"><td>&nbsp;</td><td></td></tr>'.repeat(Math.max(0, 10 - P.registros.length))}</tbody></table>`;
    } else {
      const vazia = `<tr><td></td>${T.grupos.map(g => `<td>${marc(g, {})}</td>`).join('')}<td>Descrição:</td></tr>`;
      corpo = `<table class="imp-tab"><thead><tr><th style="width:11%">DATAS</th>${T.grupos.map(g => `<th>${esc(g.titulo.toUpperCase())}</th>`).join('')}<th>OBSERVAÇÃO</th></tr></thead><tbody>
        ${P.registros.map(r => `<tr><td>${fmtData(r.data)}</td>${T.grupos.map(g => `<td>${marc(g, r)}</td>`).join('')}<td>Descrição: ${br(r.descricao)}</td></tr>`).join('')}
        ${vazia.repeat(Math.max(0, 3 - P.registros.length))}</tbody></table>`;
    }
    const objetivos = T.objetivosOpcoes
      ? T.objetivosOpcoes.map(o => `( ${x(c.objetivos_marcados?.includes(o))} ) ${esc(o)}`).join(' &nbsp; ') + (c.objetivos ? `<br>${br(c.objetivos)}` : '')
      : br(c.objetivos || '');
    return `<div id="impressao-pront" class="so-impressao pront-imp">
      <div class="imp-topo"><img src="assets/logo.jpg" alt=""><h1>${esc(T.titulo)}</h1></div>
      <p><b>MÊS:</b> ${esc(nomeMes(P.mes))}</p>
      <p><b>PACIENTE:</b> ${esc(P.paciente.nome)} &nbsp;&nbsp; <b>Dia de atendimento:</b> ${esc(c.dia_atendimento || '')}</p>
      <p><b>Objetivos terapêuticos:</b> ${objetivos}</p>
      ${T.estilos ? `<p><b>Estilo de aprendizagem:</b> ${T.estilos.map(e => `( ${x(c.estilo?.includes(e))} ) ${esc(e)}`).join(' &nbsp; ')}</p>` : ''}
      <p class="imp-sub"><b>INSTRUMENTOS UTILIZADOS</b></p>
      ${T.testes ? sn(c.testes, 'Testes aplicados') : ''}
      ${sn(c.protocolos, 'Protocolos')}
      ${T.obsClinica === 'antes' ? obs : ''}
      ${corpo}
      ${T.obsClinica === 'depois' ? obs : ''}
      <div class="imp-assin-pront">______________________________________<br>ASSINATURA E CARIMBO DO TERAPEUTA
        <br><small>${esc(P.terapeuta.nome)}${P.terapeuta.especialidade ? ' — ' + esc(P.terapeuta.especialidade) : ''}</small></div>
    </div>`;
  }

  return { lista, editor };
}
