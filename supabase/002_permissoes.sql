-- =====================================================================
-- Permissões da API para usuários LOGADOS.
-- Projetos Supabase novos podem não expor tabelas criadas por SQL.
-- As regras RLS do schema.sql continuam valendo: cada um só vê o que pode.
-- Visitantes não logados (anon) continuam sem acesso às tabelas.
-- Rode no SQL Editor > New query > Run (pode rodar mais de uma vez).
-- =====================================================================
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles, public.pacientes, public.folhas, public.atendimentos, public.alteracoes
to authenticated;

grant execute on function
  public.is_recepcao(), public.is_ativo(), public.folha_do_usuario(uuid), public.folha_editavel(uuid)
to authenticated;
