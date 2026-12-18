# Controle Diário de Atendimentos

Versão digital da folha **"Controle Diário de Atendimentos — Terapeuta"**.
Cada terapeuta usa pelo celular, com login próprio e a própria lista de pacientes.
A recepção confere as folhas e tira os relatórios.

## O que o sistema faz

**Terapeuta**
- Folha do dia com a grade de horários (08:00 a 16:00, de 30 em 30 min; dá para incluir outros horários)
- Em cada horário entram um ou mais pacientes (atendimento em dupla, por exemplo), com:
  Realizado / Falta / Cancelado, Reposição, Valor/Qtde e Observação
- Resumo do dia calculado sozinho: realizados, faltas, cancelados, reposições e total computado
- "Assinar e enviar à recepção". Depois do envio, toda alteração exige **justificativa** e fica no histórico
- Lista de pacientes: quem é digitado na folha entra na lista automaticamente; dá para renomear e arquivar
- Relatório por período, com exportação para planilha (CSV, abre no Excel)

**Recepção**
- Conferência do dia: situação da folha de cada terapeuta e os totais
- Abre qualquer folha, marca como conferida (a folha fica fechada) e pode reabrir com justificativa
- Relatório por terapeuta e por paciente, com exportação CSV
- Equipe: libera o acesso de quem se cadastrou, define o papel, a especialidade e a unidade
- Impressão da folha no layout da folha de papel (A4 deitado)

## Testar agora (modo demonstração)

Com `SUPABASE_URL` vazio em `js/config.js`, o sistema roda em **modo demonstração**: os dados ficam só no navegador.

```powershell
python -m http.server 5174 --bind 127.0.0.1
```

Depois abra http://127.0.0.1:5174 e entre com um dos usuários de exemplo.
(Abrir o `index.html` direto com dois cliques não funciona: o navegador bloqueia os módulos JavaScript.)

## Colocar no ar para a equipe (Supabase + hospedagem grátis)

1. **Crie o banco.** Crie uma conta em https://supabase.com e um projeto novo (região *South America (São Paulo)*).
2. **Monte as tabelas.** No projeto, abra **SQL Editor → New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. **Configure o login.** Em **Authentication → Sign In / Providers → Email**, deixe *Email* ativo.
   Se não quiser que cada pessoa confirme o e-mail, desligue *Confirm email*.
4. **Ligue o app ao banco.** Em **Project Settings → API**, copie a *Project URL* e a chave *anon public* para `js/config.js`.
5. **Publique a pasta** (são só arquivos estáticos). Opções gratuitas:
   - **Netlify**: em app.netlify.com/drop, arraste a pasta do projeto;
   - **Vercel** ou **GitHub Pages**: conectando um repositório.
6. Depois de publicar, em **Authentication → URL Configuration** do Supabase, coloque o endereço do site em *Site URL*.
7. **Crie a primeira conta.** Ela vira **Recepção** automaticamente. As contas seguintes entram como terapeuta **aguardando liberação** (aba *Equipe*).

No celular, dá para usar o menu do navegador → **Adicionar à tela inicial**, e o sistema passa a abrir como um aplicativo.

## Horários

Sessões de 30 minutos, de manhã das 08h às 12h e à tarde das 13h às 17h (ajustável em `js/config.js`).
Cada horário aceita até **3 pacientes** juntos (dupla ou trio). Se o turno da folha for "Manhã" ou "Tarde", a grade mostra só aquele período.

## Prontuários

Um prontuário por paciente por mês, no modelo da especialidade da terapeuta (definida na aba **Equipe**):
Fonoaudiológico, Psicológico, Musicoterapia, Psicomotor e Psicopedagógico, iguais aos modelos em Word.

- Na folha do dia, todo atendimento marcado como **Realizado** ganha o botão **📋 Prontuário**, que abre o prontuário do
  paciente no mês e já oferece **Registrar a sessão** daquele dia.
- A aba **Prontuários** mostra, por mês, as sessões realizadas que ainda estão sem registro.
- **Imprimir prontuário** gera a página A4 no layout do modelo, com linhas em branco para completar à mão se necessário.
- Só a terapeuta escreve no próprio prontuário. A recepção pode **ver e imprimir**, mas não editar.
- Precisa do `supabase/004_prontuarios.sql` rodado no Supabase.

## Senhas

- **Recepção → Equipe → Redefinir senha**: define uma senha provisória para o terapeuta (a tela já sugere uma).
  No próximo login, o terapeuta é obrigado a criar a própria senha. Isso também confirma o e-mail de quem nunca confirmou.
  Precisa do `supabase/003_senhas.sql` rodado no Supabase.
- **Enviar link por e-mail** / **Esqueci minha senha**: o Supabase manda um link para criar nova senha.
  Atenção: o e-mail padrão do Supabase só entrega para os membros da equipe do projeto e tem limite por hora.
  Para os terapeutas receberem, configure um SMTP próprio (Authentication → Emails → SMTP Settings) e
  inclua o endereço do site em Authentication → URL Configuration → Redirect URLs.
  Sem isso, use a redefinição pela recepção.
- **Menu da conta → Alterar minha senha**: disponível para todos.

## Tema escuro

O botão ☾/☀ no topo alterna entre claro e escuro, e a escolha fica salva no aparelho. Sem escolha, o app segue o tema do celular ou computador.

## Treino

Abra o endereço com `?demo` no final (ex.: `https://seusite/?demo`) para usar o modo demonstração sem mexer no banco real.

## Segurança e LGPD

- As regras de acesso ficam **no banco** (Row Level Security): o terapeuta só lê e grava os próprios pacientes e folhas; a recepção vê tudo.
  A chave *anon* no `config.js` é pública por natureza; quem protege os dados são essas regras.
- O terapeuta não consegue alterar o próprio papel nem se liberar sozinho.
- Folha conferida não pode ser editada pelo terapeuta. Alterações depois do envio ficam registradas com autor, data e justificativa, e não podem ser apagadas.
- São dados de saúde: guarde só o necessário (nome do paciente basta) e use senhas fortes.

## Estrutura

```
index.html            página única do app
css/styles.css        visual (celular primeiro, tema escuro, impressão)
js/config.js          configuração (Supabase, horários, nome da clínica)
js/app.js             telas e regras
js/store-supabase.js  dados reais (Supabase)
js/store-local.js     dados do modo demonstração (navegador)
js/util.js            utilidades
supabase/schema.sql   tabelas + regras de segurança
```
