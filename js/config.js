// ================================================================
// Configuração do sistema
// ----------------------------------------------------------------
// Deixe SUPABASE_URL e SUPABASE_ANON_KEY vazios para usar o
// MODO DEMONSTRAÇÃO (dados só no navegador, para testar).
// Para uso real, cole aqui os dados do seu projeto Supabase
// (Project Settings > API). A chave "anon" é pública por design:
// quem protege os dados são as regras RLS do arquivo supabase/schema.sql.
// ================================================================

export const SUPABASE_URL = 'https://dqaaywmxxgpehzflohwe.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_4E3IPsB1uPN4IU3HFILVfw_Ch-9VPmB';

// Nome que aparece na folha impressa (opcional)
export const NOME_CLINICA = '';

// Grade de horários: cada sessão tem 30 minutos.
// "fim" é o horário em que o período termina (a última sessão começa 30 min antes).
export const HORARIOS = {
  intervaloMin: 30,
  periodos: [
    { nome: 'Manhã', inicio: '08:00', fim: '12:00' },
    { nome: 'Tarde', inicio: '13:00', fim: '17:00' },
  ],
};

// Quantos pacientes podem ser atendidos juntos no mesmo horário (dupla, trio…)
export const MAX_PACIENTES_POR_HORARIO = 3;
