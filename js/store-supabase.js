// Camada de dados REAL: Supabase (login + banco Postgres com regras RLS).
// Mesma interface de store-local.js.
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const CAMPOS_AT = ['folha_id', 'horario', 'paciente_id', 'paciente_nome', 'status', 'reposicao', 'qtde', 'observacao'];

const TRADUCOES = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme seu e-mail pelo link que enviamos antes de entrar.'],
  [/user already registered/i, 'Este e-mail já está cadastrado.'],
  [/password should be at least/i, 'A senha precisa ter pelo menos 6 caracteres.'],
  [/row-level security/i, 'Você não tem permissão para esta ação (a folha pode já ter sido conferida).'],
  [/failed to fetch|network/i, 'Sem conexão com o servidor. Verifique a internet.'],
  [/should be different from the old/i, 'A nova senha precisa ser diferente da atual.'],
  [/redefinir_senha_terapeuta|could not find the function/i, 'Redefinição de senha não instalada: rode supabase/003_senhas.sql no Supabase.'],
  [/prontuari.*(does not exist|schema cache)|relation "public.prontuarios"/i, 'Prontuários não instalados: rode supabase/004_prontuarios.sql no Supabase.'],
  [/rate limit|for security purposes/i, 'Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.'],
];
const traduz = msg => (TRADUCOES.find(([re]) => re.test(msg)) || [, msg])[1];

export async function criarStoreSupabase(url, key) {
  const { createClient } = await import(CDN);
  const sb = createClient(url, key);
  let meuPerfil = null;

  const ok = ({ data, error }) => { if (error) throw new Error(traduz(error.message)); return data; };

  // Busca todas as linhas, contornando o limite padrão de 1000 por consulta
  async function todos(montar) {
    const out = []; const passo = 1000;
    for (let i = 0; ; i += passo) {
      const lote = ok(await montar().range(i, i + passo - 1));
      out.push(...lote);
      if (lote.length < passo) return out;
    }
  }

  const store = {
    demo: false,

    async init() {
      const { data: { session } } = await sb.auth.getSession();
      return session ? store.perfil() : null;
    },
    async perfil() {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return (meuPerfil = null);
      meuPerfil = ok(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
      return meuPerfil;
    },

    async login(email, senha) { ok(await sb.auth.signInWithPassword({ email: email.trim(), password: senha })); },
    async cadastrar(nome, email, senha) {
      const d = ok(await sb.auth.signUp({ email: email.trim(), password: senha, options: { data: { nome } } }));
      return { sessao: !!d.session };
    },
    async sair() { await sb.auth.signOut(); meuPerfil = null; },

    // Senhas
    async alterarMinhaSenha(senha) {
      ok(await sb.auth.updateUser({ password: senha }));
      const u = meuPerfil || await store.perfil();
      if (u?.trocar_senha) ok(await sb.from('profiles').update({ trocar_senha: false }).eq('id', u.id));
    },
    async redefinirSenha(id, senha) { ok(await sb.rpc('redefinir_senha_terapeuta', { alvo: id, nova_senha: senha })); },
    async enviarLinkSenha(email) {
      ok(await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname }));
    },

    async listarPerfis() { return ok(await sb.from('profiles').select('*').order('nome')); },
    async atualizarPerfil(id, patch) { ok(await sb.from('profiles').update(patch).eq('id', id)); },

    async listarPacientes(tid) { return ok(await sb.from('pacientes').select('*').eq('terapeuta_id', tid).order('nome')); },
    async salvarPaciente(p) {
      const { id, criado_em, ...dados } = p;
      if (id) return ok(await sb.from('pacientes').update(dados).eq('id', id).select().single());
      return ok(await sb.from('pacientes').insert(dados).select().single());
    },

    async obterFolha(tid, data) {
      return ok(await sb.from('folhas').select('*').eq('terapeuta_id', tid).eq('data', data).maybeSingle());
    },
    async criarFolha(f) {
      const { data, error } = await sb.from('folhas').insert(f).select().single();
      if (error?.code === '23505') return store.obterFolha(f.terapeuta_id, f.data); // já existe
      if (error) throw new Error(traduz(error.message));
      return data;
    },
    async atualizarFolha(id, patch) { return ok(await sb.from('folhas').update(patch).eq('id', id).select().single()); },
    async listarFolhasPeriodo(inicio, fim, tid) {
      return todos(() => {
        let q = sb.from('folhas').select('*').gte('data', inicio).lte('data', fim).order('data');
        return tid ? q.eq('terapeuta_id', tid) : q;
      });
    },

    async listarAtendimentos(fid) {
      return ok(await sb.from('atendimentos').select('*').eq('folha_id', fid).order('horario').order('criado_em'));
    },
    async salvarAtendimento(a) {
      const dados = Object.fromEntries(CAMPOS_AT.filter(k => k in a).map(k => [k, a[k]]));
      if (a.id) return ok(await sb.from('atendimentos').update(dados).eq('id', a.id).select().single());
      return ok(await sb.from('atendimentos').insert(dados).select().single());
    },
    async excluirAtendimento(id) { ok(await sb.from('atendimentos').delete().eq('id', id)); },

    async registrarAlteracao(a) {
      const u = meuPerfil || await store.perfil();
      ok(await sb.from('alteracoes').insert({ ...a, usuario_id: u.id, usuario_nome: u.nome }));
    },
    async listarAlteracoes(fid) {
      return ok(await sb.from('alteracoes').select('*').eq('folha_id', fid).order('em', { ascending: false }));
    },

    // Prontuários
    async obterProntuario(tid, pid, mes, tipo) {
      return ok(await sb.from('prontuarios').select('*').eq('terapeuta_id', tid).eq('paciente_id', pid).eq('mes', mes).eq('tipo', tipo).maybeSingle());
    },
    async criarProntuario(p) {
      const { data, error } = await sb.from('prontuarios').insert(p).select().single();
      if (error?.code === '23505') return store.obterProntuario(p.terapeuta_id, p.paciente_id, p.mes, p.tipo);
      if (error) throw new Error(traduz(error.message));
      return data;
    },
    async atualizarProntuario(id, patch) {
      return ok(await sb.from('prontuarios').update({ ...patch, atualizado_em: new Date().toISOString() }).eq('id', id).select().single());
    },
    async listarProntuariosMes(mes, tid) {
      let q = sb.from('prontuarios').select('*, prontuario_registros(data)').eq('mes', mes);
      if (tid) q = q.eq('terapeuta_id', tid);
      return ok(await q);
    },
    async listarRegistros(pid) {
      return ok(await sb.from('prontuario_registros').select('*').eq('prontuario_id', pid).order('data').order('criado_em'));
    },
    async salvarRegistro(r) {
      const dados = { prontuario_id: r.prontuario_id, data: r.data, marcacoes: r.marcacoes || {}, descricao: r.descricao || '' };
      if (r.id) return ok(await sb.from('prontuario_registros').update({ ...dados, atualizado_em: new Date().toISOString() }).eq('id', r.id).select().single());
      return ok(await sb.from('prontuario_registros').insert(dados).select().single());
    },
    async excluirRegistro(id) { ok(await sb.from('prontuario_registros').delete().eq('id', id)); },

    async relatorio(inicio, fim, tid) {
      const rows = await todos(() => {
        let q = sb.from('atendimentos').select('*, folhas!inner(data, terapeuta_id)')
          .gte('folhas.data', inicio).lte('folhas.data', fim).order('id');
        return tid ? q.eq('folhas.terapeuta_id', tid) : q;
      });
      return rows.map(({ folhas, ...r }) => ({ ...r, data: folhas.data, terapeuta_id: folhas.terapeuta_id }));
    },
  };
  return store;
}
