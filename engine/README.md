# Motor de escalas 5x2

Gera escalas respeitando as regras da EC 141/2026 e do decreto nº 13.173/2026.
Sem dependências. Roda em Node 18+ e em Edge Functions do Supabase (Deno).

## Uso

```js
import { gerarEscala } from "./escala.js";

const resultado = gerarEscala({
  funcionarios: [{ id: "uuid-1", tipo_jornada: "padrao", ativo: true }],
  periodoInicio: "2027-01-04",
  periodoFim: "2027-01-10",
  regras,               // linhas da tabela `regras` (status, parametros, vigencia_inicio, vigencia_fim, codigo, versao)
  dataReferencia: "2027-01-04",
  ativarLiminares: [],  // ex.: ["DIARIO_8H24_SEM_ACORDO"] só com aprovação do jurídico
  minimoPorDia: 0,      // cobertura mínima de funcionários trabalhando por dia
});
```

Retorno:

- `itens`: `{ funcionario_id, data, tipo, horas }` por dia. `tipo` é `trabalho`, `folga` ou `folga_domingo`.
- `regras_versao`: regras usadas, para gravar em `escalas.regras_versao`.
- `alertas`: avisos para o gestor (`jornada`, `liminar`, `descanso`, `cobertura`, `nao_suportado`).

## Regras de negócio

- Só entra regra com status `vigente`. Regras `liminar` só entram se estiverem em `ativarLiminares`. `pendente` e `nao_verificada` nunca entram.
- A escala 5x2 só é gerada quando `DOIS_RSR` está vigente. Antes de 16/12/2026, o motor recusa.
- Jornada: 42h até 15/12/2027 e 40h depois. Se a fase for de 42h, a carga diária é `42 / 5 = 8,4h`, acima do limite de 8h. Sem liminar, o motor usa 8h por dia e avisa que a semana fica em 40h.
- Folgas: duas por semana. Quando a preferência pelo domingo está ativa, metade dos funcionários folga no domingo a cada semana, alternando.
- Só o tipo `padrao` é gerado. `12x36`, `turno_revezamento` e `alto_salario_negociado` geram alerta e ficam de fora.

## Testes

```
npm test
```

## Limites desta versão

- Não considera turnos com horário de início e fim, nem intervalo entre jornadas (11h).
- Não considera convenção coletiva. Isso entra na próxima versão, por cliente.
- Distribui folgas por funcionário, sem olhar a cobertura por setor.
