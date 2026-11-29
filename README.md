# Folga Certa

Software de escala de folgas e turnos para empresas brasileiras, com as regras da jornada 5x2 e o descanso entre jornadas já embutidos. O gestor monta a escala da semana em minutos, em vez de montar planilha, e o sistema avisa antes de a escala virar problema trabalhista.

> **Status:** em desenvolvimento. A versão atual cobre escala 5x2, turnos com descanso de 11h, configurações por empresa e cadastro com e-mail corporativo. Ainda não há cobrança automática.

---

## Sumário

1. [Para quem é](#para-quem-é)
2. [O que a aplicação faz](#o-que-a-aplicação-faz)
3. [Como funciona a escala](#como-funciona-a-escala)
4. [Legislação e regras](#legislação-e-regras)
5. [Arquitetura](#arquitetura)
6. [Tecnologias](#tecnologias)
7. [Modelo de dados](#modelo-de-dados)
8. [Segurança e isolamento entre empresas](#segurança-e-isolamento-entre-empresas)
9. [Planos e limites](#planos-e-limites)
10. [Estrutura do repositório](#estrutura-do-repositório)
11. [Como rodar e testar](#como-rodar-e-testar)
12. [Publicação](#publicação)
13. [Limitações conhecidas](#limitações-conhecidas)
14. [Roadmap](#roadmap)
15. [Decisões de produto](#decisões-de-produto)
16. [Glossário](#glossário)

---

## Para quem é

- **Empresas de transporte e logística**, onde motoristas trabalham em turnos e o descanso entre jornadas é o principal risco.
- **Empresas com escala por turno**: segurança, saúde, varejo, indústria.
- **Times pequenos e médios** que controlam folgas em planilha ou caderno.
- **RH e gestores** que precisam mostrar que a escala segue a lei.

O cliente típico tem entre 5 e 200 funcionários e não tem uma pessoa dedicada a escala.

## O que a aplicação faz

### Gestor

- Escolhe a segunda-feira de início e gera a escala da semana com um clique.
- Vê a escala em **grade** (computador) ou em **cartões por pessoa** (celular).
- Troca o dia de uma pessoa tocando na célula. A regra é conferida na hora, e a mudança é gravada logo após a validação.
- Vê a lista de **problemas** da escala: folgas erradas, dia sem cobertura mínima, descanso insuficiente entre turnos e jornada acima do limite.
- Cadastra pessoas, define os dias de trabalho por semana de cada uma e, quando a empresa trabalha com turnos, quais turnos cada pessoa pode fazer.
- Cadastra turnos (nome, início e fim). Turnos que passam da meia-noite, como 22:00 às 06:00, são aceitos.
- Configura a empresa: mínimo de pessoas por dia, preferência por folga no domingo, uso de turnos e uso da liminar de 8h24 (com aviso).
- Troca entre empresas, quando a conta tem mais de uma.

### Cadastro e acesso

- Cadastro com **e-mail corporativo** e senha. Provedores pessoais (Gmail, Hotmail, Yahoo, UOL, BOL e outros) são bloqueados na tela.
- Depois de entrar, o usuário cadastra a própria empresa (nome e CNPJ opcional).
- Cada conta vê apenas as empresas em que é membro.

### Página de apresentação

- `web/index.html`: página pública com dores, solução, público e preço, pensada para SEO.

## Como funciona a escala

O motor (`engine/escala.js`) é um código JavaScript puro, sem dependências. Ele roda no navegador e também na Edge Function do Supabase, com o mesmo resultado.

### Entrada

- Lista de funcionários ativos, com dias de trabalho por semana (1 a 5) e turnos permitidos.
- Período (início e fim).
- Regras vigentes na data (tabela `regras`).
- Configurações da empresa.
- Turnos ativos (quando a empresa trabalha com turnos).

### Passo a passo

1. **Valida as regras** de cada dia. Só entram regras com status `vigente` no período. Liminares entram apenas se a empresa tiver ativado. Regras `pendente` e `nao_verificada` nunca entram.
2. **Define folgas por pessoa**: cada pessoa folga `7 - dias_trabalho_semana` dias por semana, em blocos consecutivos que giram a cada semana. Com a preferência ativa, metade da equipe folga no domingo, alternando por semana.
3. **Define turnos** (quando ativo): para cada dia trabalhado, escolhe um turno permitido à pessoa. Prioriza turnos com menos gente já escalada, e nunca escolhe um turno que deixe menos de **11 horas de descanso** em relação ao dia anterior. Se não houver opção segura, gera um alerta.
4. **Calcula horas**: sem turno, divide a jornada semanal pelos dias de trabalho, respeitando o limite diário. Com turno, usa a duração do turno.
5. **Valida cada semana completa**: folgas exatas e jornada semanal não ultrapassada.
6. **Valida a cobertura mínima** por dia.
7. **Devolve** os itens (pessoa, data, tipo, horas, turno) e os alertas.

### Tipos de item

| Tipo | Significado |
|---|---|
| `trabalho` | Dia trabalhado (com ou sem turno) |
| `folga` | Folga comum |
| `folga_domingo` | Folga no domingo (conta para a preferência) |

### Ciclo de troca manual

- Sem turnos: folga ↔ trabalho.
- Com turnos: folga → turno 1 → turno 2 → ... → turno n → folga.

Cada troca passa por validação antes de gravar: folgas da semana, cobertura do dia e descanso com os dias vizinhos.

## Legislação e regras

> **Aviso:** o conteúdo abaixo é um resumo de trabalho para desenvolvimento. Não substitui a orientação jurídica. Cada regra tem um status na tabela `regras`, e as que não estão confirmadas ficam fora do cálculo.

| Código | Tema | Status atual | Observação |
|---|---|---|---|
| `JORNADA_MAX_42` | Jornada semanal de 42h | vigente (até a vigência da nova regra) | EC 141/2026, fase de transição |
| `JORNADA_MAX_40` | Jornada semanal de 40h | vigente a partir da data da lei | Confirmar data exata |
| `DOIS_RSR` | Dois dias de descanso semanal | vigente | Base da escala 5x2 |
| `FOLGA_PREFERENCIAL_DOMINGO` | Preferência por folga no domingo | vigente | Configurável pela empresa |
| `LIMITE_DIARIO_8H` | Limite de 8h por dia | vigente | CLT |
| `DIVISOR_210` / `DIVISOR_200` | Divisores para cálculo de horas mensais | vigente | Decreto 13.173/2026. Usado em cálculo de salário, ainda não no motor |
| `COMPENSATORIO_CCT` | Compensação por acordo ou convenção | vigente | Depende de acordo coletivo |
| `ALTO_SALARIO_NEGOCIADO` | Regra para alto salário com negociação | vigente | Depende de acordo |
| `DIARIO_8H24_SEM_ACORDO` | Liminar de 8h24 por dia | **liminar, provisória** | Decisão ainda não julgada. Só ativa com a empresa optando por ela |
| `REGIME_12X36` | Escala 12x36 | **pendente** | Não gerada pelo motor |
| `MEI_ME_EPP_TRANSICAO` | Regras de transição para micro e pequenas empresas | **pendente** | Não aplicada |
| `PRAZOS_NEGOCIACAO_90_180` | Prazos de negociação de 90 e 180 dias | **não verificada** | Não aplicada |

Regras de CLT usadas diretamente:

- **Art. 66 (interjornada):** pelo menos 11 horas consecutivas de descanso entre duas jornadas. É a base da checagem de turnos.
- **Art. 67 (descanso semanal):** 24 horas consecutivas por semana, preferencialmente aos domingos.

Termos e números de decretos e emendas devem ser conferidos nas fontes oficiais (Planalto, Diário Oficial da União, site do STF para as ADIs) antes de qualquer decisão comercial ou jurídica.

## Arquitetura

```
┌──────────────────────┐      ┌──────────────────────────────┐
│ GitHub Pages         │      │ Supabase                     │
│ web/index.html       │      │  ├─ Auth (e-mail e senha)    │
│ web/cadastro.html    │ ───▶ │  ├─ Postgres + RLS           │
│ web/escala.html      │      │  └─ Edge Function            │
│ (HTML + JS estático) │      │     gerarEscala (Deno)       │
└──────────────────────┘      │     └─ escala.js (motor)     │
                              └──────────────────────────────┘
```

- **Front:** páginas HTML estáticas, sem framework, publicadas no GitHub Pages.
- **Banco e autenticação:** Supabase. O navegador conversa direto com o Postgres pela API, protegido por RLS.
- **Geração de escala:** Edge Function. O motor roda no servidor, com o token do próprio usuário, então as regras de acesso valem também aqui.
- **Motor:** `engine/escala.js` é a fonte. A cópia em `functions/gerarEscala/` deve ser idêntica (ver [Publicação](#publicação)).

## Tecnologias

| Camada | Tecnologia | Por quê |
|---|---|---|
| Hospedagem do front | GitHub Pages | Gratuito, sem servidor para manter |
| Banco | PostgreSQL (Supabase) | Relacional, com RLS para isolamento |
| Autenticação | Supabase Auth | E-mail e senha, confirmação por e-mail |
| Lógica no servidor | Supabase Edge Functions (Deno) | Roda o motor com o token do usuário |
| Motor de escala | JavaScript ES Modules, sem dependências | Igual no navegador e no servidor |
| Testes do motor | `node:test` (Node 22) | Nativo, sem instalar nada |
| Front | HTML, CSS e JavaScript puros | Simples de publicar e de manter |
| SDK | `@supabase/supabase-js` v2 | Oficial, via CDN (jsDelivr) |

## Modelo de dados

Principais tabelas (todas com `empresa_id` quando aplicável):

| Tabela | Conteúdo |
|---|---|
| `contas` | Uma linha por usuário, com o plano (`gratuito` ou `pago`) |
| `empresas` | Empresa cadastrada (nome, documento) |
| `empresa_membros` | Quem acessa cada empresa |
| `setores` | Setores da empresa |
| `funcionarios` | Pessoas: nome, tipo de jornada, dias de trabalho por semana, turnos permitidos, ativo |
| `turnos` | Turnos da empresa: nome, início, fim, ativo |
| `configuracoes` | Mínimo por dia, preferência por domingo, uso de turnos, uso da liminar |
| `regras` | Regras legais, com versão, vigência e status |
| `escalas` | Cabeçalho de uma escala gerada (período, versão das regras, quem gerou) |
| `escala_itens` | Um registro por pessoa e dia: tipo, horas, turno, início e fim |

Migrações em `db/migrations/`, na ordem:

| Arquivo | O que faz |
|---|---|
| `0001_init.sql` | Tabelas, RLS e regras iniciais |
| `0002_onboarding_e_testes.sql` | Função `criar_empresa` |
| `0003_grants.sql` | Permissões para usuários autenticados |
| `0004_planos_uma_empresa.sql` | Planos e limite de uma empresa no gratuito |
| `0005_horas_em_escala_itens.sql` | Campo de horas por item |
| `0006_dias_trabalho_por_funcionario.sql` | Dias de trabalho por pessoa |
| `0007_configuracoes.sql` | Configurações da empresa |
| `0008_turnos.sql` | Turnos, flag de turnos e restrição por pessoa |

## Segurança e isolamento entre empresas

- **RLS ligado em todas as tabelas de dados.** As políticas usam a função `minhas_empresas()`, que devolve só as empresas do usuário logado.
- **Duas chaves do Supabase:**
  - *Publishable* (`sb_publishable_...`): pode ficar no front, porque só vale com as regras de RLS.
  - *Secret* (`sb_secret_...` ou `service_role`): **nunca** entra em arquivo do site, nem no GitHub. Só fica em variáveis de ambiente do servidor.
- **Edge Function sem chave secreta:** ela usa o token do próprio usuário. Se o usuário não for membro da empresa, a função devolve 403.
- **Teste de isolamento** em `web/teste-isolamento-v2.html`: cria duas contas, tenta ler dados de uma empresa com a outra conta e confirma que o acesso é negado.
- **Cadastro com e-mail corporativo:** bloqueio de provedores pessoais na tela. O servidor ainda não bloqueia, o que pode ser feito com um Auth Hook.
- **Limpeza de dados de teste:** `db/limpeza_dados_teste.sql`, que só apaga empresas com nome de teste e membros com e-mail `@teste.com`.

## Planos e limites

| Recurso | Gratuito | Pago |
|---|---|---|
| Empresas por conta | 1 | Ilimitadas |
| Pessoas por empresa | Até 10 | A definir |
| Regras específicas da empresa | Não | Sim, com configuração feita junto |

A troca de plano hoje é manual, pela tabela `contas`, até existir cobrança automática.

## Estrutura do repositório

```
folgacerta/
├── README.md
├── docs/
│   └── especificacao.md          modelo de dados e tabela de regras
├── db/
│   ├── migrations/               0001 a 0008, em ordem
│   └── limpeza_dados_teste.sql
├── engine/
│   ├── package.json              "type": "module", script de teste
│   ├── regras.js                 seleção de regras vigentes
│   ├── escala.js                 motor da escala
│   ├── escala.test.js            testes do motor (15)
├── functions/
│   └── gerarEscala/
│       ├── index.ts              Edge Function
│       ├── escala.js             cópia de engine/escala.js
│       └── regras.js             cópia de engine/regras.js
└── web/
    ├── index.html                página de apresentação (SEO)
    ├── cadastro.html             criar conta com e-mail corporativo
    ├── escala.html               tela do gestor
    └── teste-isolamento-v2.html  teste de isolamento entre contas
```

## Como rodar e testar

### Testes do motor

Requer Node 22 ou superior.

```bash
cd engine
npm test
```

Esperado: 15 testes passando. Os testes cobrem:

- Regras antes da vigência e liminar desligada/ligada
- Escala 5x2 com folga exata por semana
- Preferência por folga no domingo
- Pessoas com 1 a 5 dias de trabalho
- Turnos com 11h de descanso, turnos com campos preenchidos e restrição por pessoa
- Cobertura mínima e pessoas inativas

### Teste de isolamento

Abra `web/teste-isolamento-v2.html` no navegador, entre com uma conta de teste e siga os passos da própria página.

### Ambiente local

Não há build. Para testar a tela, sirva a pasta `web` com qualquer servidor estático. Exemplo:

```bash
cd web
python -m http.server 8080
```

Depois abra `http://localhost:8080/escala.html`. O Supabase precisa aceitar `localhost` nas URLs de redirecionamento.

## Publicação

1. **Banco:** rodar as migrações em ordem no SQL Editor do Supabase. Cada uma é idempotente quando possível.
2. **Função:** publicar `functions/gerarEscala` com `index.ts`, `escala.js` e `regras.js` na mesma pasta. Sempre que o motor mudar, copie `engine/escala.js` e `engine/regras.js` para `functions/gerarEscala/`.
3. **Front:** publicar a pasta `web` no GitHub Pages, com `index.html` na raiz do site.
4. **Autenticação:** em Authentication → URL Configuration, o *Site URL* e as *Redirect URLs* devem apontar para o endereço publicado.

## Limitações conhecidas

- **Descanso entre períodos:** a checagem de 11h não olha o último dia da escala anterior. Ela só vale dentro do período gerado.
- **Turnos por pessoa:** a restrição existe no banco e no motor, e agora tem tela. Ainda não há validação de que a pessoa tem turnos suficientes para cobrir a semana.
- **Mudança de configuração:** alterações só valem na próxima escala gerada. Não há aviso automático de escala desatualizada.
- **Jornadas especiais:** 12x36, MEI e outras jornadas especiais geram alerta e ficam para preenchimento manual.
- **Cálculo salarial:** não é feito. Os divisores existem como regra, mas não são usados.
- **Fuso horário:** as datas são tratadas em UTC, o que funciona para datas sem hora. Não há cálculo de horas por minuto além do descanso.
- **Validação de domínio de e-mail:** só na tela.

## Roadmap

### Agora

- [x] Escala 5x2 com folgas exatas por semana
- [x] Cobertura mínima por dia
- [x] Turnos com 11h de descanso
- [x] Restrição de turnos por pessoa
- [x] Configurações por empresa
- [x] Cadastro com e-mail corporativo
- [x] Página de apresentação com SEO básico
- [ ] Publicação com domínio próprio
- [ ] `sitemap.xml`, `robots.txt` e `noindex` na tela de escala
- [ ] Teste completo do cadastro, confirmação de e-mail e nova empresa

### Próximo

- [ ] Checagem de descanso entre o último dia da escala anterior e o primeiro dia da nova
- [ ] Aviso quando a configuração muda depois da escala gerada, com botão para regerar
- [ ] Exportação da escala em PDF e impressão
- [ ] Histórico de escalas com comparação entre versões
- [ ] Registro de quem alterou cada dia (auditoria)
- [ ] Auth Hook para bloquear domínios pessoais no servidor

### Depois

- [ ] Cobrança automática (plano pago)
- [ ] Regras específicas por empresa, configuradas pelo time
- [ ] Notificação por e-mail ou WhatsApp para as pessoas da escala
- [ ] Setores com gestores diferentes
- [ ] Escala 12x36 quando a regra for confirmada
- [ ] Cálculo de horas extras e banco de horas
- [ ] Aplicativo para as pessoas consultarem a própria escala
- [ ] Conformidade com a LGPD (termo de uso, política de privacidade, exclusão de dados)

### Pendências jurídicas

- Confirmar a vigência e a redação final da EC 141/2026 e do Decreto 13.173/2026.
- Acompanhar a liminar de 8h24 (ADIs 8041 e 8042, conforme o material de referência).
- Confirmar os prazos de negociação de 90 e 180 dias.
- Definir as regras de transição para MEI e ME/EPP.

## Decisões de produto

- **Uma empresa no plano gratuito.** Simplifica a primeira experiência e limita o custo de suporte.
- **Login por e-mail corporativo, sem Gmail.** Cliente B2B, e a conta fica ligada à empresa.
- **Motor no navegador e no servidor com o mesmo código.** Evita divergência entre a tela e o resultado gerado.
- **Liminar desligada por padrão.** Ativar exige decisão consciente da empresa, com orientação do jurídico.
- **Alertas em vez de bloqueio** para jornada e descanso. O gestor decide, e o sistema deixa o problema visível.
- **Sem framework no front.** Menos peças para manter enquanto o time é pequeno.

## Glossário

- **5x2:** cinco dias de trabalho e dois de descanso por semana.
- **Folga:** dia de descanso previsto na escala.
- **RSR (descanso semanal remunerado):** descanso semanal previsto em lei.
- **Interjornada:** intervalo entre o fim de uma jornada e o início da seguinte. Mínimo de 11h pela CLT.
- **Turno:** período fixo de trabalho com início e fim, como manhã, tarde ou noite.
- **Cobertura:** número de pessoas trabalhando em um dia.
- **RLS (Row Level Security):** regra do banco que limita quais linhas cada usuário pode ver ou alterar.
- **Liminar:** decisão provisória de tribunal, válida até o julgamento final.
- **Publishable key:** chave pública do Supabase, usada no navegador.
- **Secret key:** chave privada do Supabase, usada só no servidor.

---

*Projeto mantido por uma equipe de duas pessoas. Contribuições e dúvidas: abrir uma issue no repositório.*
