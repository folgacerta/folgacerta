# Contexto do projeto Folga Certa (para outra IA)

Você vai me ajudar com um projeto chamado **Folga Certa**: um SaaS brasileiro de escala de folgas e turnos para empresas, com as regras da jornada 5x2. Responda em português do Brasil, de forma direta. Prefiro respostas curtas, com código completo quando for alterar arquivo, e sem perguntas em excesso: se faltar uma informação, assuma a opção mais razoável, diga qual escolheu e siga.

Não peça chaves secretas. Nunca coloque `service_role` ou `sb_secret_...` em arquivo do site.

## 1. O que é

Gestores montam a escala semanal de funcionários sem planilha. O sistema gera a escala respeitando:

- Jornada 5x2 (folgas exatas por semana conforme os dias de trabalho de cada pessoa).
- Cobertura mínima de pessoas trabalhando por dia.
- Preferência por folga no domingo.
- Turnos (madrugada, manhã, tarde, noite) com **11 horas de descanso** entre turnos seguidos da mesma pessoa (art. 66 da CLT).
- Restrição de turnos por pessoa (ex.: motorista que só faz noite).
- Alertas em vez de bloqueio para jornada acima do limite, descanso insuficiente e dias sem cobertura.

Público: transporte, logística, segurança, saúde, varejo, pequenas e médias empresas com escala por turno.

Modelo comercial: plano gratuito com **uma empresa por conta** e até 10 pessoas. Plano pago com mais empresas, ainda sem cobrança automática (a troca é manual pela tabela `contas`).

Equipe: duas pessoas. O dono do projeto (eu) e uma IA assistente que escreve o código e entrega os arquivos.

## 2. Stack

- **Front:** HTML, CSS e JavaScript puros, sem framework, em arquivos únicos. Publicado no **GitHub Pages**.
- **Supabase:** Postgres, Auth (e-mail e senha, com confirmação), RLS, e Edge Functions em Deno.
- **Motor de escala:** JavaScript ES Modules sem dependências. Roda no navegador (não usado hoje) e na Edge Function. Testes com `node:test` (Node 22), comando `npm test` na pasta `engine`.
- SDK: `@supabase/supabase-js@2` via CDN jsDelivr.
- Ainda não há domínio próprio. Vamos comprar um.

## 3. Estrutura do repositório

Pasta local no computador do dono: `C:\Users\ecelestrino2\folgacerta`

```
folgacerta/
├── README.md                       documentação completa (ler primeiro se possível)
├── docs/especificacao.md           modelo de dados e tabela de regras
├── db/
│   ├── migrations/
│   │   ├── 0001_init.sql           tabelas, RLS, regras iniciais
│   │   ├── 0002_onboarding_e_testes.sql   função criar_empresa
│   │   ├── 0003_grants.sql         permissões para authenticated
│   │   ├── 0004_planos_uma_empresa.sql    tabela contas, plano, limite de 1 empresa no gratuito
│   │   ├── 0005_horas_em_escala_itens.sql
│   │   ├── 0006_dias_trabalho_por_funcionario.sql
│   │   ├── 0007_configuracoes.sql
│   │   └── 0008_turnos.sql         turnos, configuracoes.usa_turnos, funcionarios.turnos_permitidos (uuid[]), escala_itens.turno_id
│   └── limpeza_dados_teste.sql     apaga só empresas com nome "Teste %" e membros @teste.com
├── engine/
│   ├── package.json                "type": "module", script test = node --test
│   ├── regras.js                   regrasValidas(regras, dataISO, {ativarLiminares}), parametrosDe
│   ├── escala.js                   gerarEscala, folgasDaSemana, duracaoTurnoMin, INTERJORNADA_MIN = 660
│   └── escala.test.js              15 testes (todos passam)
├── functions/gerarEscala/
│   ├── index.ts                    Edge Function (Deno.serve)
│   ├── escala.js                   CÓPIA idêntica de engine/escala.js
│   └── regras.js                   CÓPIA idêntica de engine/regras.js
└── web/
    ├── index.html                  página de apresentação com SEO (dores, solução, preço), barra que escurece ao rolar
    ├── cadastro.html               criar conta com e-mail corporativo (bloqueia Gmail, Hotmail, etc. na tela)
    ├── escala.html                 tela principal do gestor (login, seletor de empresa, gerar escala, grade, configurações, turnos, equipe, nova empresa)
    └── teste-isolamento-v2.html    teste de RLS entre duas contas
```

**Regra importante:** toda alteração no motor (`engine/escala.js` ou `engine/regras.js`) precisa ser copiada para `functions/gerarEscala/`. Sem isso, a função publicada continua com a versão antiga.

## 4. Banco de dados (Supabase / Postgres)

Tabelas principais:

- `contas`: user_id (pk), plano (`gratuito` | `pago`).
- `empresas`: id, nome, documento.
- `empresa_membros`: quem acessa cada empresa (empresa_id, user_id).
- `setores`.
- `funcionarios`: id, empresa_id, nome, tipo_jornada (`padrao` é o único gerado), ativo, dias_trabalho_semana (1 a 5), turnos_permitidos (uuid[]; null = qualquer turno).
- `turnos`: id, empresa_id, nome, inicio (time), fim (time), ativo. Turno pode cruzar a meia-noite. Check: inicio <> fim.
- `configuracoes`: empresa_id (pk), minimo_por_dia (0 a 50), preferir_folga_domingo, usa_turnos, usar_liminar_8h24, atualizado_em.
- `regras`: codigo, versao, status (`vigente`, `liminar`, `pendente`, `nao_verificada`), parametros (jsonb), vigencia_inicio, vigencia_fim.
- `escalas`: id, empresa_id, periodo_inicio, periodo_fim, regras_versao (jsonb), gerada_por, gerada_em.
- `escala_itens`: id, escala_id, funcionario_id, data, tipo (`trabalho`, `folga`, `folga_domingo`), horas (numeric 4,2), turno_id, inicio, fim.

RLS: todas as tabelas de dados usam `empresa_id in (select minhas_empresas())`. A função `minhas_empresas()` é `security definer` e devolve as empresas do usuário logado.

Função `criar_empresa(p_nome text, p_documento text default null) returns uuid`: `security definer`, usa `pg_advisory_xact_lock` por usuário, e no plano gratuito recusa a segunda empresa com a mensagem "Seu plano gratuito permite apenas uma empresa...".

Regras cadastradas (`regras`):

- `JORNADA_MAX_42` e `JORNADA_MAX_40`: limite semanal de horas, por fase (EC 141/2026).
- `DOIS_RSR`: dois dias de descanso por semana.
- `FOLGA_PREFERENCIAL_DOMINGO`.
- `LIMITE_DIARIO_8H`.
- `DIVISOR_210` e `DIVISOR_200` (Decreto 13.173/2026; ainda não usados no cálculo).
- `COMPENSATORIO_CCT`, `ALTO_SALARIO_NEGOCIADO`.
- `DIARIO_8H24_SEM_ACORDO`: **liminar**, provisória, ativa só se a empresa marcar a opção.
- `REGIME_12X36`, `MEI_ME_EPP_TRANSICAO`: **pendentes**, não geradas.
- `PRAZOS_NEGOCIACAO_90_180`: **não verificada**.

Regras só entram no cálculo se `vigente` (ou `liminar` com a opção ativa). Pendente e não verificada nunca entram.

## 5. Motor de escala (`engine/escala.js`)

Função principal: `gerarEscala({ funcionarios, periodoInicio, periodoFim, regras, dataReferencia, ativarLiminares, minimoPorDia, preferirDomingo, turnos })`. Retorna `{ periodo, regras_versao, itens, alertas }`.

Passos:

1. Valida se a 5x2 (`DOIS_RSR`) está vigente no início do período. Se não estiver, lança erro.
2. Filtra funcionários ativos e tipo `padrao`. Outros tipos geram alerta `nao_suportado`. Dias fora de 1 a 5 geram alerta `dias_invalidos`.
3. Para cada dia, calcula folgas por pessoa com `folgasDaSemana(indice, semana, nFolgas, preferirDomingo)`: base `(indice + semana) % 7`, blocos consecutivos. Com preferência por domingo, metade da equipe folga no domingo, alternando por semana.
4. Dias de trabalho sem turno: horas = min(limite diário, jornada semanal / dias de trabalho). Caso especial: liminar 8h24 para quem trabalha 5 dias, só se ativa.
5. Dias de trabalho com turno (`alocarTurnos`): para cada pessoa, escolhe entre os turnos permitidos o que tem menos cobertura no dia. Só aceita turno com pelo menos 660 minutos (11h) de descanso em relação ao turno do dia anterior. Se nenhum serve, escolhe o de maior descanso e gera alerta `interjornada`.
6. Valida semanas completas: folgas exatas (`7 - dias_trabalho_semana`) e horas dentro da jornada. Gera alerta `descanso` e `jornada`.
7. Cobertura mínima por dia: alerta `cobertura`.

Limitações conhecidas: não checa o descanso entre o último dia da escala anterior e o primeiro da nova. O turno é escolhido de forma gulosa, então pode gerar alerta em vez de achar solução ótima.

## 6. Edge Function `gerarEscala` (`functions/gerarEscala/index.ts`)

- Recebe POST com JSON `{ empresa_id, periodo_inicio, periodo_fim, data_referencia }`.
- Exige header `Authorization` com o token do usuário. Cria o cliente Supabase com a chave publishable e esse token (sem chave secreta), então o RLS vale.
- Valida que a empresa é do usuário (select em `empresas`; se vier vazio, responde 403).
- Carrega funcionários (com `turnos_permitidos`), regras, turnos ativos e configurações. Turnos só entram se `usa_turnos` estiver ligado.
- Chama `gerarEscala`. Se der erro de validação, responde 422.
- Grava `escalas` e depois `escala_itens` em lotes de 500 (com `turno_id`, `inicio`, `fim`). Se algum lote falhar, apaga a escala criada.
- Responde 201 com `escala_id`, `total_itens`, `regras_versao` e `alertas`.
- Variáveis de ambiente usadas: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (ou `SUPABASE_ANON_KEY`).

## 7. Telas

**escala.html** (principal):

- Login com e-mail e senha. Link para criar conta.
- Seletor de empresa, aparece se a conta tiver mais de uma. A escolha fica em `localStorage` (`folgacerta.empresa`).
- "Gerar escala da semana": escolhe a segunda-feira e chama a Edge Function. Período de 7 dias.
- Grade (computador, a partir de 720px) ou cartões por pessoa (celular). Cada célula mostra folga, folga no domingo ou o turno com horário.
- Ciclo ao tocar: sem turnos, folga ↔ trabalho. Com turnos, folga → turno 1 → ... → turno n → folga.
- Validação antes de gravar: folgas exatas na semana, cobertura mínima no dia e descanso de 11h com os dias vizinhos (`conflitoInterjornada`). Atualização otimista com rollback.
- Lista de problemas (`problemas()`) no topo da escala.
- Configurações da empresa: mínimo por dia, preferência por domingo, "trabalha com turnos" (ao marcar, aparece a restrição de turnos por pessoa), liminar 8h24 (com aviso forte).
- Turnos: cadastro (nome, início, fim), remoção por desativação (`ativo = false`).
- Equipe: nome, dias de trabalho por semana (5 a 1), e turnos permitidos por pessoa (checkboxes; "Pode fazer qualquer turno" é o padrão; marcar um turno restringe a pessoa).
- Nova empresa: nome e CNPJ opcional, chama `criar_empresa`.
- A chave publishable está no próprio arquivo, por decisão do dono. Nunca colocar secret.

**cadastro.html:** e-mail corporativo + senha (mínimo 8). Bloqueia provedores pessoais na tela. Chama `auth.signUp` com redirecionamento para `escala.html`.

**index.html:** página de apresentação para SEO. A barra fica branca no topo e vira azul-marinho ao rolar (`scroll > 40px`).

**Paleta atual** (estimada a partir de prints do site vecta​consultoria.com.br, não confirmada em hex): azul `#0b84c8`, azul-marinho `#0f172a`, vermelho `#e11d48`. Aplicada em `index.html` e `cadastro.html`. A `escala.html` ainda está com o verde antigo `#1d6b3a`, de propósito. Aguardando os hex exatos do dono.

## 8. Legislação de referência

- **EC 141/2026:** jornada de 42h, depois 40h semanais. Dois dias de descanso semanal (5x2).
- **Decreto 13.173/2026:** divisores 210 e 200 para cálculo de horas.
- **Liminar do ministro Dino:** jornada diária de 8h24 sem acordo. Provisória, ainda não julgada. Ações ADI 8041 e 8042 citadas no material de referência.
- **CLT art. 66:** 11 horas de descanso entre jornadas.
- **CLT art. 67:** 24 horas de descanso semanal.
- **Prazos de negociação de 90 e 180 dias:** não verificados.
- O sistema não substitui orientação jurídica. Ativar a liminar é decisão da empresa, com o jurídico dela.

Números de leis e decretos devem ser conferidos nas fontes oficiais antes de qualquer decisão.

## 9. Decisões já tomadas

- Uma empresa no plano gratuito. Mais empresas só no plano pago.
- Login por e-mail corporativo, sem Google por enquanto.
- Liminar 8h24 desligada por padrão.
- Alertas em vez de bloqueio para jornada e descanso.
- Motor com o mesmo código no navegador e no servidor.
- Sem framework no front.
- Comunicação em português.

## 10. Pendências atuais

- Comprar e configurar domínio próprio. Depois atualizar a URL canônica de `index.html` (hoje tem `SEU-USUARIO`), o `sitemap.xml`, o `og:url`, o `CNAME` do GitHub Pages e as URLs do Supabase (Site URL e Redirect URLs).
- Criar `sitemap.xml`, `robots.txt` e marcar `escala.html` como `noindex`.
- Testar o fluxo completo: cadastro, confirmação de e-mail, criar empresa, criar equipe, gerar escala com turnos.
- Confirmar que a migração 0008 foi executada no Supabase.
- Republicar a Edge Function `gerarEscala` com os arquivos atuais (`index.ts`, `escala.js`, `regras.js`).
- Receber os hex exatos da Vecta e aplicar em `escala.html`, se o dono quiser.
- Checagem de descanso entre o último dia da escala anterior e o primeiro da nova.
- Aviso quando a configuração mudou depois da escala gerada.
- Auth Hook para bloquear domínios pessoais no servidor.
- Exportação em PDF, histórico, auditoria, cobrança automática, LGPD.

## 11. Como o dono trabalha e armadilhas conhecidas

- O dono copia os arquivos entregues para a pasta `C:\Users\ecelestrino2\folgacerta` pela ferramenta de dispositivo. Ao gravar um arquivo que já foi gravado antes, use um caminho de staging novo (por exemplo, uma pasta `turnos-v5`). Senão o sistema reaproveita a versão antiga.
- Depois de gravar, conferir o tamanho com a listagem da pasta.
- No navegador, depois de atualizar a tela, usar Ctrl+F5, porque o cache antigo já causou confusão.
- O ambiente de execução do assistente não alcança `supabase.co` diretamente (proxy bloqueia). Por isso o SQL e a função são aplicados pelo próprio dono no painel do Supabase.
- Contas de teste: `empresa.a@teste.com` e `empresa.b@teste.com`, criadas em Authentication → Users. Não há senhas neste texto.
- Não há build: os arquivos HTML são publicados como estão.
- Sempre que o motor mudar, copiar `engine/escala.js` e `engine/regras.js` para `functions/gerarEscala/`, rodar `npm test` em `engine` e republicar a função.

## 12. Como me ajudar

Quando eu pedir algo:

1. Se for alteração de arquivo, entregue o arquivo completo (ou o trecho exato a substituir) e diga em uma linha o que mudou.
2. Se mexer no motor, confirme os testes e lembre de copiar para `functions/gerarEscala/`.
3. Se mexer no banco, entregue uma migração nova numerada (`0009_...sql`) e não edite as antigas.
4. Se a pergunta for jurídica, diga o que a lei diz segundo o material acima e aponte para conferir na fonte oficial.
5. Antes de sugerir algo que envolva custo, dados de clientes ou envio para terceiros, pergunte uma vez.

Primeira tarefa: leia este contexto e me diga, em até cinco linhas, o que você entendeu e qual é o próximo passo mais útil.
