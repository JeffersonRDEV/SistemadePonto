// Camada de dados do MODO DEMONSTRAÇÃO: tudo fica no localStorage deste navegador.
// Tem a mesma interface de store-supabase.js.
import { uuid, hoje } from './util.js';

const KEY = 'controle-atendimentos-demo-v1';
const agora = () => new Date().toISOString();
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
const CAMPOS_AT = ['folha_id', 'horario', 'paciente_id', 'paciente_nome', 'status', 'reposicao', 'qtde', 'observacao'];

function seed() {
  const rec = { id: uuid(), nome: 'Recepção (demo)', email: 'recepcao@demo', papel: 'recepcao', especialidade: '', unidade: 'Unidade Centro', ativo: true, criado_em: agora() };
  const ana = { id: uuid(), nome: 'Ana Souza', email: 'ana@demo', papel: 'terapeuta', especialidade: 'Fonoaudiologia', unidade: 'Unidade Centro', ativo: true, criado_em: agora() };
  const car = { id: uuid(), nome: 'Carlos Lima', email: 'carlos@demo', papel: 'terapeuta', especialidade: 'Psicomotricidade', unidade: 'Unidade Centro', ativo: true, criado_em: agora() };
  const nov = { id: uuid(), nome: 'Bruna Alves', email: 'bruna@demo', papel: 'terapeuta', especialidade: 'Psicologia', unidade: '', ativo: false, criado_em: agora() };
  const pac = (t, nome) => ({ id: uuid(), terapeuta_id: t.id, nome, ativo: true, criado_em: agora() });
  const pacientes = [
    ...['Paciente A1', 'Paciente A2', 'Paciente A3', 'Paciente A4', 'Paciente A5'].map(n => pac(ana, n)),
    ...['Paciente C1', 'Paciente C2', 'Paciente C3'].map(n => pac(car, n)),
  ];
  const folha = { id: uuid(), terapeuta_id: ana.id, data: hoje(), turno: 'Manhã e tarde', unidade: ana.unidade, especialidade: ana.especialidade, status: 'aberta', enviada_em: null, conferida_em: null, conferida_por: null, conferida_por_nome: '', criado_em: agora() };
  const at = (horario, p, status, obs = '') => ({ id: uuid(), folha_id: folha.id, horario, paciente_id: p.id, paciente_nome: p.nome, status, reposicao: false, qtde: 1, observacao: obs, criado_em: agora() });
  const atendimentos = [
    at('08:00', pacientes[0], 'falta'),
    at('08:30', pacientes[1], 'realizado'),
    at('09:00', pacientes[2], 'realizado'),
    at('09:00', pacientes[3], 'realizado'),
    at('09:30', pacientes[4], 'pendente'),
  ];
  return { profiles: [rec, ana, car, nov], pacientes, folhas: [folha], atendimentos, alteracoes: [], sessao: null };
}

export function criarStoreLocal() {
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
  const salvar = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* armazenamento indisponível */ } };
  salvar();
  const eu = () => db.profiles.find(p => p.id === db.sessao) || null;

  return {
    demo: true,

    async init() { return clone(eu()); },
    async perfil() { return clone(eu()); },

    async login(email) {
      const p = db.profiles.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!p) throw new Error('Usuário não encontrado. Na demonstração, use um dos botões acima.');
      db.sessao = p.id; salvar();
    },
    async entrarComo(id) { db.sessao = id; salvar(); },
    async cadastrar(nome, email) {
      email = String(email).trim().toLowerCase();
      if (db.profiles.some(p => p.email === email)) throw new Error('Este e-mail já está cadastrado.');
      const p = { id: uuid(), nome, email, papel: 'terapeuta', especialidade: '', unidade: '', ativo: false, criado_em: agora() };
      db.profiles.push(p); db.sessao = p.id; salvar();
      return { sessao: true };
    },
    async sair() { db.sessao = null; salvar(); },
    async alterarMinhaSenha() { const u = eu(); if (u) u.trocar_senha = false; salvar(); },
    async redefinirSenha(id) { const p = db.profiles.find(x => x.id === id); if (p) p.trocar_senha = true; salvar(); },
    async enviarLinkSenha() { /* na demonstração não há e-mail */ },
    async resetar() { db = seed(); salvar(); },

    async listarPerfis() { return clone(db.profiles).sort(porNome); },
    async atualizarPerfil(id, patch) {
      const p = db.profiles.find(x => x.id === id);
      if (p) Object.assign(p, patch); salvar();
    },

    async listarPacientes(tid) { return clone(db.pacientes.filter(p => p.terapeuta_id === tid)).sort(porNome); },
    async salvarPaciente(p) {
      let row = p.id && db.pacientes.find(x => x.id === p.id);
      if (row) Object.assign(row, p);
      else { row = { id: uuid(), ativo: true, criado_em: agora(), ...p }; db.pacientes.push(row); }
      salvar(); return clone(row);
    },

    async obterFolha(tid, data) { return clone(db.folhas.find(f => f.terapeuta_id === tid && f.data === data) || null); },
    async criarFolha(f) {
      const ex = db.folhas.find(x => x.terapeuta_id === f.terapeuta_id && x.data === f.data);
      if (ex) return clone(ex);
      const nf = { id: uuid(), turno: '', unidade: '', especialidade: '', status: 'aberta', enviada_em: null, conferida_em: null, conferida_por: null, conferida_por_nome: '', criado_em: agora(), ...f };
      db.folhas.push(nf); salvar(); return clone(nf);
    },
    async atualizarFolha(id, patch) {
      const f = db.folhas.find(x => x.id === id);
      Object.assign(f, patch); salvar(); return clone(f);
    },
    async listarFolhasPeriodo(inicio, fim, tid) {
      return clone(db.folhas.filter(f => f.data >= inicio && f.data <= fim && (!tid || f.terapeuta_id === tid)));
    },

    async listarAtendimentos(fid) {
      return clone(db.atendimentos.filter(a => a.folha_id === fid))
        .sort((a, b) => a.horario.localeCompare(b.horario) || a.criado_em.localeCompare(b.criado_em));
    },
    async salvarAtendimento(a) {
      const dados = Object.fromEntries(CAMPOS_AT.filter(k => k in a).map(k => [k, a[k]]));
      let row = a.id && db.atendimentos.find(x => x.id === a.id);
      if (row) Object.assign(row, dados);
      else {
        row = { id: uuid(), paciente_id: null, paciente_nome: '', status: 'pendente', reposicao: false, qtde: 1, observacao: '', criado_em: agora(), ...dados };
        db.atendimentos.push(row);
      }
      salvar(); return clone(row);
    },
    async excluirAtendimento(id) { db.atendimentos = db.atendimentos.filter(a => a.id !== id); salvar(); },

    async registrarAlteracao(a) {
      const u = eu();
      db.alteracoes.push({ id: uuid(), usuario_id: u?.id, usuario_nome: u?.nome || '', em: agora(), ...a });
      salvar();
    },
    async listarAlteracoes(fid) {
      return clone(db.alteracoes.filter(a => a.folha_id === fid)).sort((a, b) => b.em.localeCompare(a.em));
    },

    // Prontuários
    async obterProntuario(tid, pid, mes, tipo) {
      db.prontuarios ||= []; db.prontuario_registros ||= [];
      return clone(db.prontuarios.find(p => p.terapeuta_id === tid && p.paciente_id === pid && p.mes === mes && p.tipo === tipo) || null);
    },
    async criarProntuario(p) {
      const ex = await this.obterProntuario(p.terapeuta_id, p.paciente_id, p.mes, p.tipo);
      if (ex) return ex;
      const n = { id: uuid(), cabecalho: {}, criado_em: agora(), atualizado_em: agora(), ...p };
      db.prontuarios.push(n); salvar(); return clone(n);
    },
    async atualizarProntuario(id, patch) {
      const p = db.prontuarios.find(x => x.id === id);
      Object.assign(p, patch, { atualizado_em: agora() }); salvar(); return clone(p);
    },
    async listarProntuariosMes(mes, tid) {
      db.prontuarios ||= []; db.prontuario_registros ||= [];
      return clone(db.prontuarios.filter(p => p.mes === mes && (!tid || p.terapeuta_id === tid))
        .map(p => ({ ...p, prontuario_registros: db.prontuario_registros.filter(r => r.prontuario_id === p.id).map(r => ({ data: r.data })) })));
    },
    async listarRegistros(pid) {
      return clone((db.prontuario_registros || []).filter(r => r.prontuario_id === pid))
        .sort((a, b) => a.data.localeCompare(b.data) || a.criado_em.localeCompare(b.criado_em));
    },
    async salvarRegistro(r) {
      let row = r.id && db.prontuario_registros.find(x => x.id === r.id);
      const dados = { prontuario_id: r.prontuario_id, data: r.data, marcacoes: r.marcacoes || {}, descricao: r.descricao || '' };
      if (row) Object.assign(row, dados, { atualizado_em: agora() });
      else { row = { id: uuid(), criado_em: agora(), atualizado_em: agora(), ...dados }; db.prontuario_registros.push(row); }
      salvar(); return clone(row);
    },
    async excluirRegistro(id) { db.prontuario_registros = db.prontuario_registros.filter(r => r.id !== id); salvar(); },

    async relatorio(inicio, fim, tid) {
      const folhas = new Map(db.folhas.filter(f => f.data >= inicio && f.data <= fim && (!tid || f.terapeuta_id === tid)).map(f => [f.id, f]));
      return clone(db.atendimentos.filter(a => folhas.has(a.folha_id))
        .map(a => ({ ...a, data: folhas.get(a.folha_id).data, terapeuta_id: folhas.get(a.folha_id).terapeuta_id })));
    },
  };
}
