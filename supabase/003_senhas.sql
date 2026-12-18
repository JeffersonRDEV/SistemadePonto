-- =====================================================================
-- Redefinição de senha pela RECEPÇÃO
-- A recepção define uma senha provisória para um terapeuta; no próximo
-- login o terapeuta é obrigado a trocar. Rode no SQL Editor > Run.
-- =====================================================================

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
