import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarEscala } from "./escala.js";

// Espelho do seed de db/migrations/0001_init.sql (mesmos códigos, parâmetros e vigências)
const REGRAS = [
  { codigo: "JORNADA_MAX_42", versao: 1, status: "vigente", parametros: { horas_semanais: 42 }, vigencia_inicio: "2026-12-16", vigencia_fim: "2027-12-15" },
  { codigo: "JORNADA_MAX_40", versao: 1, status: "vigente", parametros: { horas_semanais: 40 }, vigencia_inicio: "2027-12-16", vigencia_fim: null },
  { codigo: "DOIS_RSR", versao: 1, status: "vigente", parametros: { folgas_semanais: 2 }, vigencia_inicio: "2026-12-16", vigencia_fim: null },
  { codigo: "FOLGA_PREFERENCIAL_DOMINGO", versao: 1, status: "vigente", parametros: { preferencia: "domingo" }, vigencia_inicio: "2026-12-16", vigencia_fim: null },
  { codigo: "LIMITE_DIARIO_8H", versao: 1, status: "vigente", parametros: { horas_diarias: 8 }, vigencia_inicio: null, vigencia_fim: null },
  { codigo: "DIARIO_8H24_SEM_ACORDO", versao: 1, status: "liminar", parametros: { horas_diarias: 8.4 }, vigencia_inicio: "2026-12-16", vigencia_fim: "2027-12-15" },
  { codigo: "REGIME_12X36", versao: 1, status: "pendente", parametros: {}, vigencia_inicio: null, vigencia_fim: "2027-12-16" },
];

const funcionarios = (n, tipo = "padrao") =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, tipo_jornada: tipo, ativo: true }));

const doFuncionario = (itens, id) => itens.filter((i) => i.funcionario_id === id);

test("antes da vigência da 5x2, o motor recusa gerar a escala", () => {
  assert.throws(
    () =>
      gerarEscala({
        funcionarios: funcionarios(2),
        periodoInicio: "2026-12-01",
        periodoFim: "2026-12-07",
        regras: REGRAS,
        dataReferencia: "2026-12-01",
      }),
    /não está vigente/
  );
});

test("dezembro/2026: carga diária fica em 8h e o alerta explica o limite de 42h", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(2),
    periodoInicio: "2026-12-16",
    periodoFim: "2026-12-22",
    regras: REGRAS,
    dataReferencia: "2026-12-16",
  });

  const trabalho = r.itens.filter((i) => i.tipo === "trabalho");
  assert.ok(trabalho.length > 0);
  assert.ok(trabalho.every((i) => i.horas === 8));
  assert.ok(r.alertas.some((a) => a.tipo === "jornada" && /acima do limite de 8h/.test(a.mensagem)));
});

test("semana completa: cada funcionário tem exatamente dois descansos", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(4),
    periodoInicio: "2027-01-04", // segunda
    periodoFim: "2027-01-10", // domingo
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  for (const id of ["f0", "f1", "f2", "f3"]) {
    const folgas = doFuncionario(r.itens, id).filter((i) => i.tipo !== "trabalho");
    assert.equal(folgas.length, 2, `funcionário ${id}`);
  }
  assert.ok(!r.alertas.some((a) => a.tipo === "descanso"));
});

test("preferência por domingo: metade dos funcionários folga no domingo nessa semana", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(4),
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  const folgaDomingo = r.itens.filter((i) => i.data === "2027-01-10" && i.tipo === "folga_domingo");
  assert.equal(folgaDomingo.length, 2);
});

test("liminar ativada: carga de 8h24 por dia, com aviso para confirmar com o jurídico", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(2),
    periodoInicio: "2026-12-16",
    periodoFim: "2026-12-20",
    regras: REGRAS,
    dataReferencia: "2026-12-16",
    ativarLiminares: ["DIARIO_8H24_SEM_ACORDO"],
  });

  const trabalho = r.itens.filter((i) => i.tipo === "trabalho");
  assert.ok(trabalho.every((i) => i.horas === 8.4));
  assert.ok(r.alertas.some((a) => a.tipo === "liminar"));
  assert.ok(r.regras_versao.some((rv) => rv.codigo === "DIARIO_8H24_SEM_ACORDO"));
});

test("a partir de 16/12/2027, a jornada é de 40h (8h por dia) sem alerta", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(2),
    periodoInicio: "2028-01-03", // segunda
    periodoFim: "2028-01-09", // domingo
    regras: REGRAS,
    dataReferencia: "2028-01-03",
  });

  const trabalho = r.itens.filter((i) => i.tipo === "trabalho");
  assert.ok(trabalho.every((i) => i.horas === 8));
  assert.equal(r.alertas.filter((a) => a.tipo === "jornada").length, 0);
  assert.ok(r.regras_versao.some((rv) => rv.codigo === "JORNADA_MAX_40"));
});

test("tipos de jornada ainda não suportados não entram na escala e geram alerta", () => {
  const equipe = [
    { id: "a", tipo_jornada: "padrao", ativo: true },
    { id: "b", tipo_jornada: "12x36", ativo: true },
  ];
  const r = gerarEscala({
    funcionarios: equipe,
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-06",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  assert.equal(doFuncionario(r.itens, "b").length, 0);
  assert.ok(doFuncionario(r.itens, "a").length > 0);
  assert.ok(r.alertas.some((a) => a.tipo === "nao_suportado" && a.funcionario_id === "b"));
});

test("cobertura mínima: alerta quando poucos funcionários trabalham no dia", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(2),
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-04",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
    minimoPorDia: 3,
  });

  assert.ok(r.alertas.some((a) => a.tipo === "cobertura" && a.data === "2027-01-04"));
});

test("funcionário com 4 dias de trabalho: 3 folgas e 4 dias trabalhados na semana", () => {
  const equipe = [{ id: "a", tipo_jornada: "padrao", ativo: true, dias_trabalho_semana: 4 }];
  const r = gerarEscala({
    funcionarios: equipe,
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  const itensA = doFuncionario(r.itens, "a");
  assert.equal(itensA.filter((i) => i.tipo === "trabalho").length, 4);
  assert.equal(itensA.filter((i) => i.tipo !== "trabalho").length, 3);
  assert.ok(itensA.filter((i) => i.tipo === "trabalho").every((i) => i.horas === 8));
  assert.ok(!r.alertas.some((a) => a.tipo === "descanso"));
});

test("sem preferência por domingo, cada pessoa continua com suas folgas da semana", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(4),
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
    preferirDomingo: false,
  });

  for (const id of ["f0", "f1", "f2", "f3"]) {
    const folgas = doFuncionario(r.itens, id).filter((i) => i.tipo !== "trabalho");
    assert.equal(folgas.length, 2, `funcionário ${id}`);
  }
});

const TURNOS = [
  { id: "noite", nome: "Noite", inicio: "22:00", fim: "06:00" },
  { id: "manha", nome: "Manhã", inicio: "06:00", fim: "14:00" },
  { id: "tarde", nome: "Tarde", inicio: "14:00", fim: "22:00" },
];

// Descanso em minutos entre dois dias seguidos trabalhados da mesma pessoa
function descansosDaPessoa(itensPessoa, turnos) {
  const porData = new Map(itensPessoa.map((i) => [i.data, i]));
  const resultados = [];
  for (const it of itensPessoa) {
    if (it.tipo !== "trabalho" || !it.turno_id) continue;
    const dataSeguinte = new Date(Date.parse(it.data + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    const prox = porData.get(dataSeguinte);
    if (!prox || prox.tipo !== "trabalho" || !prox.turno_id) continue;

    const t1 = turnos.find((t) => t.id === it.turno_id);
    const t2 = turnos.find((t) => t.id === prox.turno_id);
    const min = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
    const dur1 = ((min(t1.fim) - min(t1.inicio)) + 1440) % 1440 || 1440;
    const fimAbs = min(t1.inicio) + dur1; // em relação ao início do dia `it.data`
    const iniAbs = 1440 + min(t2.inicio); // início do dia seguinte
    resultados.push({ data: it.data, descanso: iniAbs - fimAbs, funcionario: it.funcionario_id });
  }
  return resultados;
}

test("com turnos: toda pessoa tem pelo menos 11h entre turnos seguidos, ou o conflito é avisado", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(4),
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
    turnos: TURNOS,
  });

  for (const id of ["f0", "f1", "f2", "f3"]) {
    const violacoes = descansosDaPessoa(doFuncionario(r.itens, id), TURNOS).filter((x) => x.descanso < 660);
    for (const v of violacoes) {
      assert.ok(
        r.alertas.some((a) => a.tipo === "interjornada" && a.funcionario_id === id && a.data === v.data),
        `descanso de ${v.descanso} min sem alerta para ${id} em ${v.data}`
      );
    }
  }
});

test("com turnos: os dias trabalhados recebem turno, início e fim", () => {
  const r = gerarEscala({
    funcionarios: funcionarios(2),
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-06",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
    turnos: TURNOS,
  });

  const trabalho = r.itens.filter((i) => i.tipo === "trabalho");
  assert.ok(trabalho.length > 0);
  assert.ok(trabalho.every((i) => i.turno_id && i.inicio && i.fim));
  assert.ok(trabalho.every((i) => i.horas === 8));
});

test("com turnos: pessoa restrita a um turno só faz esse turno", () => {
  const equipe = [
    { id: "a", nome: "Ana", tipo_jornada: "padrao", ativo: true, dias_trabalho_semana: 5, turnos_permitidos: ["tarde"] },
    { id: "b", nome: "Bruno", tipo_jornada: "padrao", ativo: true, dias_trabalho_semana: 5 },
  ];
  const r = gerarEscala({
    funcionarios: equipe,
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
    turnos: TURNOS,
  });

  const anaTurnos = doFuncionario(r.itens, "a").filter((i) => i.tipo === "trabalho").map((i) => i.turno_id);
  assert.ok(anaTurnos.length > 0);
  assert.ok(anaTurnos.every((t) => t === "tarde"));
});

test("dias de trabalho fora de 1 a 5 geram alerta e a pessoa fica de fora", () => {
  const equipe = [
    { id: "a", nome: "Ana", tipo_jornada: "padrao", ativo: true, dias_trabalho_semana: 6 },
    { id: "b", nome: "Bruno", tipo_jornada: "padrao", ativo: true, dias_trabalho_semana: 5 },
  ];
  const r = gerarEscala({
    funcionarios: equipe,
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-10",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  assert.equal(doFuncionario(r.itens, "a").length, 0);
  assert.ok(doFuncionario(r.itens, "b").length > 0);
  assert.ok(r.alertas.some((a) => a.tipo === "dias_invalidos" && /Ana/.test(a.mensagem)));
});

test("funcionários inativos não entram na escala", () => {
  const equipe = [
    { id: "a", tipo_jornada: "padrao", ativo: true },
    { id: "b", tipo_jornada: "padrao", ativo: false },
  ];
  const r = gerarEscala({
    funcionarios: equipe,
    periodoInicio: "2027-01-04",
    periodoFim: "2027-01-05",
    regras: REGRAS,
    dataReferencia: "2027-01-04",
  });

  assert.equal(doFuncionario(r.itens, "b").length, 0);
});
