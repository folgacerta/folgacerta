# Folga Certa: especificação técnica (v0.1)

## Escopo desta versão

Núcleo do produto:

- Cadastro de empresa, setores e funcionários
- Motor de regras da escala 5x2 (EC 141/2026 e decreto nº 13.173/2026)
- Geração de escala semanal ou mensal respeitando as regras vigentes na data
- Registro da versão das regras usada em cada escala

Fora desta versão: integração com ponto e folha, personalização por convenção coletiva, cálculo de folha.

## Princípios

1. **Regra com status e vigência.** Nenhuma regra é aplicada sem estar marcada como `vigente` na data da geração.
2. **Regra fora do código.** Parâmetros (horas, divisores, datas) ficam no banco, para mudanças não exigirem deploy.
3. **Rastreabilidade.** Toda escala guarda o conjunto de regras usado e a data de geração.
4. **Responsabilidade do cliente.** A empresa valida a configuração com seu jurídico ou contador. O sistema informa isso na interface.

## Modelo de dados

```
empresas 1---N setores
empresas 1---N funcionarios N---1 setores
empresas 1---N escalas 1---N escala_itens N---1 funcionarios
regras (globais, versionadas, com vigência)
conjuntos_regras (snapshot de regras usado em cada escala)
```

### Entidades

- **empresas**: id, nome, documento, criado_em
- **empresa_membros**: user_id (Supabase Auth), empresa_id, papel (`admin`, `gestor`)
- **setores**: id, empresa_id, nome
- **funcionarios**: id, empresa_id, setor_id, nome, tipo_jornada (`padrao`, `12x36`, `turno_revezamento`, `alto_salario_negociado`), ativo
- **regras**: codigo (único), descricao, parametros (jsonb), status (`vigente`, `liminar`, `pendente`, `nao_verificada`), vigencia_inicio, vigencia_fim, fonte, versao
- **escalas**: id, empresa_id, periodo_inicio, periodo_fim, regras_versao (jsonb com os códigos e versões usados), gerada_em
- **escala_itens**: id, escala_id, funcionario_id, data, tipo (`trabalho`, `folga`, `folga_domingo`), inicio, fim

## Regras iniciais (seed)

| código | parâmetros | vigência | status |
|---|---|---|---|
| `JORNADA_MAX_42` | `{ "horas_semanais": 42 }` | 2026-12-16 a 2027-12-15 | vigente |
| `JORNADA_MAX_40` | `{ "horas_semanais": 40 }` | 2027-12-16 em diante | vigente |
| `DOIS_RSR` | `{ "folgas_semanais": 2 }` | 2026-12-16 em diante | vigente |
| `FOLGA_PREFERENCIAL_DOMINGO` | `{ "preferencia": "domingo" }` | 2026-12-16 em diante | vigente |
| `LIMITE_DIARIO_8H` | `{ "horas_diarias": 8 }` | sempre | vigente |
| `DIVISOR_210` | `{ "divisor": 210 }` | 2026-12-16 a 2027-12-15 | vigente (reportada, conferir) |
| `DIVISOR_200` | `{ "divisor": 200 }` | 2027-12-16 em diante | vigente (reportada, conferir) |
| `COMPENSATORIO_CCT` | `{ "exige": "convencao_ou_acordo" }` | sempre | vigente |
| `ALTO_SALARIO_NEGOCIADO` | `{ "limite_remuneracao": 21188.87 }` | sempre | vigente (reportada, conferir) |
| `DIARIO_8H24_SEM_ACORDO` | `{ "horas_diarias": 8.4 }` | 2026-12-16 a 2027-12-15 | liminar (desligada por padrão) |
| `REGIME_12X36` | `{ "ate": "2027-12-16" }` | até 2027-12-16 | pendente |
| `MEI_ME_EPP_TRANSICAO` | `{}` | a definir | pendente (lei complementar) |
| `PRAZOS_NEGOCIACAO_90_180` | `{}` | não verificada | não verificada |

## Motor de regras: contrato

Entrada: empresa, funcionários ativos, período, data de referência.

Saída: escala com itens por dia e a lista de regras aplicadas.

Passos:

1. Carregar regras com `status = 'vigente'` e vigência cobrindo o período.
2. Para cada funcionário, calcular a carga semanal permitida pela fase vigente.
3. Distribuir folgas: duas por semana, uma preferencialmente no domingo, quando a operação permitir.
4. Validar: teto semanal, teto diário, dois descansos por semana, intervalo entre jornadas.
5. Gravar a escala e o snapshot das regras (`regras_versao`).

Se uma validação falhar, a escala não é gravada e o motivo é devolvido ao gestor.

## Segurança

- Row Level Security em todas as tabelas de dados de empresa.
- Cada usuário acessa apenas as empresas em que é membro.
- Regras são somente leitura para usuários comuns. Alterações passam por admin do produto.
- Dados de funcionários são dados pessoais (LGPD). O projeto Supabase fica em região do Brasil.

## Próximos passos

1. Migração inicial e seed das regras (feito no arquivo `db/migrations/0001_init.sql`)
2. Motor de regras em `engine/`, com testes para os casos de borda (semana com feriado, folga no domingo, horista)
3. Front estático em `web/`, publicado no GitHub Pages
4. Primeiro piloto com 2 ou 3 empresas
