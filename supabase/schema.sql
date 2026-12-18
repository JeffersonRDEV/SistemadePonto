-- =====================================================================
-- Controle Diário de Atendimentos — esquema do banco (Supabase/Postgres)
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run.
-- =====================================================================

-- ---------- Perfis (1 por usuário do Supabase Auth) ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  nome          text not null default '',
  email         text,
  papel         text not null default 'terapeuta' check (papel in ('terapeuta','recepcao')),
  especialidade text not null default '',
  unidade       text not null default '',
  ativo         boolean not null default false,   -- recepção libera o acesso
  criado_em     timestamptz not null default now()
);

-- ---------- Pacientes (cada terapeuta tem os seus) ----------
create table if not exists public.pacientes (
  id           uuid primary key default gen_random_uuid(),
  terapeuta_id uuid not null references public.profiles(id) on delete cascade,
  nome         text not null,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now()
);
create index if not exists pacientes_terapeuta_idx on public.pacientes(terapeuta_id);

-- ---------- Folha diária (1 por terapeuta por dia) ----------
create table if not exists public.folhas (
  id             uuid primary key default gen_random_uuid(),
  terapeuta_id   uuid not null references public.profiles(id) on delete cascade,
  data           date not null,
  turno          text not null default '',
  unidade        text not null default '',
  especialidade  text not null default '',
  status         text not null default 'aberta' check (status in ('aberta','enviada','conferida')),
  enviada_em     timestamptz,
  conferida_em   timestamptz,
  conferida_por  uuid references public.profiles(id),
  conferida_por_nome text not null default '',
  criado_em     timestamptz not null default now(),
  unique (terapeuta_id, data)
);
create index if not exists folhas_data_idx on public.folhas(data);

-- ---------- Atendimentos (1 linha por paciente por horário) ----------
create table if not exists public.atendimentos (
  id            uuid primary key default gen_random_uuid(),
  folha_id      uuid not null references public.folhas(id) on delete cascade,
  horario       text not null,                       -- 'HH:MM'
  paciente_id   uuid references public.pacientes(id) on delete set null,
  paciente_nome text not null default '',
  status        text not null default 'pendente' check (status in ('pendente','realizado','falta','cancelado')),
  reposicao     boolean not null default false,
  qtde          numeric not null default 1,
  observacao    text not null default '',
  criado_em     timestamptz not null default now()
);
create index if not exists atendimentos_folha_idx on public.atendimentos(folha_id);

-- ---------- Histórico de alterações após o envio ----------
create table if not exists public.alteracoes (
  id            uuid primary key default gen_random_uuid(),
  folha_id      uuid not null references public.folhas(id) on delete cascade,
  usuario_id    uuid references public.profiles(id),
  usuario_nome  text not null default '',
  descricao     text not null,
  justificativa text not null,
  em            timestamptz not null default now()
);
create index if not exists alteracoes_folha_idx on public.alteracoes(folha_id);

-- ---------- Funções auxiliares ----------
create or replace function public.is_recepcao() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and papel = 'recepcao' and ativo);
$$;

create or replace function public.is_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and ativo);
$$;

-- Dono de uma folha (usado pelas políticas de atendimentos/alterações)
create or replace function public.folha_do_usuario(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from folhas where id = f and terapeuta_id = auth.uid());
$$;

create or replace function public.folha_editavel(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from folhas where id = f and terapeuta_id = auth.uid() and status <> 'conferida');
$$;

-- Cria o perfil automaticamente quando alguém se cadastra.
-- O PRIMEIRO usuário vira recepção ativa; os demais entram como terapeuta aguardando liberação.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare primeiro boolean;
begin
  select not exists (select 1 from profiles) into primeiro;
  insert into profiles (id, nome, email, papel, ativo)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
    new.email,
    case when primeiro then 'recepcao' else 'terapeuta' end,
    primeiro
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Terapeuta não pode se promover nem se ativar sozinho
create or replace function public.protege_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_recepcao() then
    new.papel := old.papel;
    new.ativo := old.ativo;
  end if;
  return new;
end $$;

drop trigger if exists protege_perfil on public.profiles;
create trigger protege_perfil before update on public.profiles
  for each row execute function public.protege_perfil();

-- =====================================================================
-- Segurança por linha (RLS): terapeuta só vê o que é dele,
-- recepção vê e confere tudo.
-- =====================================================================
alter table public.profiles     enable row level security;
alter table public.pacientes    enable row level security;
alter table public.folhas       enable row level security;
alter table public.atendimentos enable row level security;
alter table public.alteracoes   enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.is_recepcao());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (id = auth.uid() or public.is_recepcao());

-- pacientes
drop policy if exists pacientes_all on public.pacientes;
create policy pacientes_all on public.pacientes for all
  using ((terapeuta_id = auth.uid() and public.is_ativo()) or public.is_recepcao())
  with check ((terapeuta_id = auth.uid() and public.is_ativo()) or public.is_recepcao());

-- folhas
drop policy if exists folhas_select on public.folhas;
create policy folhas_select on public.folhas for select
  using ((terapeuta_id = auth.uid() and public.is_ativo()) or public.is_recepcao());
drop policy if exists folhas_insert on public.folhas;
create policy folhas_insert on public.folhas for insert
  with check ((terapeuta_id = auth.uid() and public.is_ativo()) or public.is_recepcao());
drop policy if exists folhas_update on public.folhas;
create policy folhas_update on public.folhas for update
  using ((terapeuta_id = auth.uid() and public.is_ativo() and status <> 'conferida') or public.is_recepcao())
  with check ((terapeuta_id = auth.uid() and status <> 'conferida') or public.is_recepcao());

-- atendimentos
drop policy if exists atend_select on public.atendimentos;
create policy atend_select on public.atendimentos for select
  using ((public.folha_do_usuario(folha_id) and public.is_ativo()) or public.is_recepcao());
drop policy if exists atend_write on public.atendimentos;
create policy atend_write on public.atendimentos for all
  using ((public.folha_editavel(folha_id) and public.is_ativo()) or public.is_recepcao())
  with check ((public.folha_editavel(folha_id) and public.is_ativo()) or public.is_recepcao());

-- alterações (só inserção e leitura; ninguém apaga o histórico)
drop policy if exists alt_select on public.alteracoes;
create policy alt_select on public.alteracoes for select
  using (public.folha_do_usuario(folha_id) or public.is_recepcao());
drop policy if exists alt_insert on public.alteracoes;
create policy alt_insert on public.alteracoes for insert
  with check ((public.folha_do_usuario(folha_id) and public.is_ativo()) or public.is_recepcao());


-- ---------- Permissões da API para usuários logados (RLS continua valendo) ----------
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles, public.pacientes, public.folhas, public.atendimentos, public.alteracoes
to authenticated;

grant execute on function
  public.is_recepcao(), public.is_ativo(), public.folha_do_usuario(uuid), public.folha_editavel(uuid)
to authenticated;


-- ---------- Redefinição de senha pela recepção (ver também 003_senhas.sql) ----------
alter table public.profiles add column if not exists trocar_senha boolean not null default false;

create or replace function public.redefinir_senha_terapeuta(alvo uuid, nova_senha text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_recepcao() then
    raise exception 'Apenas a recepção pode redefinir senhas.';
  end if;
  if alvo = auth.uid() then
    raise exception 'Para a sua própria conta, use "Alterar minha senha".';
  end if;
  if not exists (select 1 from public.profiles where id = alvo and papel = 'terapeuta') then
    raise exception 'Só é possível redefinir a senha de terapeutas.';
  end if;
  if length(coalesce(nova_senha, '')) < 6 then
    raise exception 'A senha precisa ter pelo menos 6 caracteres.';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(nova_senha, extensions.gen_salt('bf')),
         -- a recepção conhece a pessoa: se ela nunca confirmou o e-mail, a conta fica confirmada
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = alvo;

  update public.profiles set trocar_senha = true where id = alvo;
end $$;

revoke all on function public.redefinir_senha_terapeuta(uuid, text) from public, anon;
grant execute on function public.redefinir_senha_terapeuta(uuid, text) to authenticated;


-- ---------- Prontuários (ver também 004_prontuarios.sql) ----------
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
