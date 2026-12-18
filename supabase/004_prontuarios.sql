-- =====================================================================
-- Prontuários mensais por paciente (modelos: Fonoaudiológico, Psicológico,
-- Musicoterapia, Psicomotor e Psicopedagógico).
-- Um prontuário = terapeuta + paciente + mês + modelo; cada sessão vira um registro.
-- Rode no SQL Editor > New query > Run (pode rodar mais de uma vez).
-- =====================================================================

create table if not exists public.prontuarios (
  id            uuid primary key default gen_random_uuid(),
  terapeuta_id  uuid not null references public.profiles(id) on delete cascade,
  paciente_id   uuid not null references public.pacientes(id) on delete cascade,
  paciente_nome text not null default '',
  mes           text not null check (mes ~ '^\d{4}-\d{2}$'),            -- 'AAAA-MM'
  tipo          text not null check (tipo in ('fono','psico','musico','psicomotor','psicopedagogico')),
  cabecalho     jsonb not null default '{}'::jsonb,                      -- objetivos, instrumentos, observação clínica…
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (terapeuta_id, paciente_id, mes, tipo)
);
create index if not exists prontuarios_mes_idx on public.prontuarios(mes);

create table if not exists public.prontuario_registros (
  id             uuid primary key default gen_random_uuid(),
  prontuario_id  uuid not null references public.prontuarios(id) on delete cascade,
  data           date not null,
  marcacoes      jsonb not null default '{}'::jsonb,                     -- itens marcados de cada grupo
  descricao      text not null default '',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists pront_reg_idx on public.prontuario_registros(prontuario_id, data);

create or replace function public.prontuario_do_usuario(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from prontuarios where id = p and terapeuta_id = auth.uid());
$$;

alter table public.prontuarios          enable row level security;
alter table public.prontuario_registros enable row level security;

-- Terapeuta: lê e escreve os próprios. Recepção: só leitura (conferência e impressão).
drop policy if exists pront_select on public.prontuarios;
create policy pront_select on public.prontuarios for select
  using ((terapeuta_id = auth.uid() and public.is_ativo()) or public.is_recepcao());
drop policy if exists pront_write on public.prontuarios;
create policy pront_write on public.prontuarios for all
  using (terapeuta_id = auth.uid() and public.is_ativo())
  with check (terapeuta_id = auth.uid() and public.is_ativo());

drop policy if exists pront_reg_select on public.prontuario_registros;
create policy pront_reg_select on public.prontuario_registros for select
  using ((public.prontuario_do_usuario(prontuario_id) and public.is_ativo()) or public.is_recepcao());
drop policy if exists pront_reg_write on public.prontuario_registros;
create policy pront_reg_write on public.prontuario_registros for all
  using (public.prontuario_do_usuario(prontuario_id) and public.is_ativo())
  with check (public.prontuario_do_usuario(prontuario_id) and public.is_ativo());

grant select, insert, update, delete on public.prontuarios, public.prontuario_registros to authenticated;
grant execute on function public.prontuario_do_usuario(uuid) to authenticated;
