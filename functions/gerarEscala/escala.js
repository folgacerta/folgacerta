// Motor de escalas 5x2 (EC 141/2026, decreto nº 13.173/2026).
//
// Entrada: funcionários, período, regras, configurações e turnos (opcional).
// Saída: itens por funcionário e dia, regras usadas e alertas.
//
// Convenções:
// - Semana começa na segunda-feira. Dia da semana: 0 = domingo, 1..6 = segunda a sábado.
// - Datas em UTC.
// - Só o tipo de jornada "padrao" é gerado. Os demais geram alerta.
// - dias_trabalho_semana vai de 1 a 5. Folgas = 7 - dias_trabalho_semana.
// - Com turnos: cada dia trabalhado recebe um turno, e entre dois turnos seguidos
//   da mesma pessoa há pelo menos 11h de descanso (CLT, art. 66).

import { regrasValidas, parametrosDe } from "./regras.js";

const MS_DIA = 86_400_000;
const MIN_DIA = 1440;
const DIAS_TRABALHO_PADRAO = 5;
export const INTERJORNADA_MIN = 11 * 60;

const parseISO = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const toISO = (dt) => dt.toISOString().slice(0, 10);

const addDias = (dt, n) => new Date(dt.getTime() + n * MS_DIA);

const diaIndex = (dt) => Math.round(dt.getTime() / MS_DIA);

const segundaDaSemana = (dt) => {
  const dow = dt.getUTCDay();
  return addDias(dt, dow === 0 ? -6 : 1 - dow);
};

// "HH:MM" ou "HH:MM:SS" -> minutos desde 00:00
const hhmmParaMin = (s) => {
  const [h, m] = String(s).split(":").map(Number);
  return h * 60 + m;
};

const minParaHHMM = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Duração de um turno em minutos. Turno que passa da meia-noite é aceito.
export function duracaoTurnoMin(inicio, fim) {
  const d = (hhmmParaMin(fim) - hhmmParaMin(inicio) + MIN_DIA) % MIN_DIA;
  return d === 0 ? MIN_DIA : d;
}

// Jornada semanal vigente na data. Se mais de uma fase valer, usa a mais restritiva.
function jornadaSemanalNaData(regras, dataISO, ativarLiminares) {
  const horas = regrasValidas(regras, dataISO, { ativarLiminares })
    .filter((r) => r.codigo.startsWith("JORNADA_MAX_"))
    .map((r) => r.parametros.horas_semanais);

  if (horas.length === 0) {
    throw new Error(`Nenhuma regra de jornada vigente em ${dataISO}`);
  }
  return Math.min(...horas);
}

// Dias de folga de um funcionário numa semana, em blocos consecutivos que giram a cada semana.
// Com a preferência pelo domingo, metade das pessoas (alternando por semana) folga no domingo.
function folgasDaSemana(indice, semana, nFolgas, preferirDomingo) {
  const base = (indice + semana) % 7;
  const dias = [];
  for (let k = 0; k < nFolgas; k++) dias.push((base + k) % 7);

  if (preferirDomingo && nFolgas > 0 && (indice + semana) % 2 === 0 && !dias.includes(0)) {
    dias[dias.length - 1] = 0;
  }
  return dias;
}

export function gerarEscala({
  funcionarios,
  periodoInicio,
  periodoFim,
  regras,
  dataReferencia,
  ativarLiminares = [],
  minimoPorDia = 0,
  preferirDomingo: preferirDomingoConfig = true,
  turnos = [],
}) {
  const alertas = [];
  const regrasUsadas = new Map();

  const registrar = (lista) => lista.forEach((r) => regrasUsadas.set(r.codigo, r.versao));

  const alertar = (alerta) => {
    if (!alertas.some((a) => a.mensagem === alerta.mensagem)) alertas.push(alerta);
  };

  const inicio = parseISO(periodoInicio);
  const fim = parseISO(periodoFim);
  if (fim < inicio) throw new Error("periodoFim anterior ao periodoInicio");

  const validasNoInicio = regrasValidas(regras, periodoInicio, { ativarLiminares });
  if (!validasNoInicio.some((r) => r.codigo === "DOIS_RSR")) {
    throw new Error(`A escala 5x2 não está vigente em ${periodoInicio}`);
  }
  registrar(validasNoInicio);

  const preferirDomingo =
    preferirDomingoConfig && validasNoInicio.some((r) => r.codigo === "FOLGA_PREFERENCIAL_DOMINGO");
  const limiteDiario = parametrosDe(validasNoInicio, "LIMITE_DIARIO_8H")?.horas_diarias ?? 8;

  // Turnos normalizados
  const turnosN = turnos.map((t) => ({
    id: t.id,
    nome: t.nome,
    inicio: minParaHHMM(hhmmParaMin(t.inicio)),
    fim: minParaHHMM(hhmmParaMin(t.fim)),
    inicioMin: hhmmParaMin(t.inicio),
    duracao: duracaoTurnoMin(t.inicio, t.fim),
  }));

  // Funcionários: ativos, do tipo "padrao", com dias de trabalho entre 1 e 5
  const suportados = [];
  for (const f of funcionarios) {
    if (f.ativo === false) continue;

    const tipo = f.tipo_jornada ?? "padrao";
    if (tipo !== "padrao") {
      alertar({
        tipo: "nao_suportado",
        funcionario_id: f.id,
        mensagem: `Tipo de jornada "${tipo}" ainda não é gerado automaticamente. Esta escala precisa ser feita manualmente.`,
      });
      continue;
    }

    const dias = f.dias_trabalho_semana ?? DIAS_TRABALHO_PADRAO;
    if (!Number.isInteger(dias) || dias < 1 || dias > 5) {
      alertar({
        tipo: "dias_invalidos",
        funcionario_id: f.id,
        mensagem: `${f.nome ?? "Um funcionário"} tem ${dias} dia(s) de trabalho por semana. O valor precisa estar entre 1 e 5, porque a lei garante 2 descansos.`,
      });
      continue;
    }

    suportados.push({ ...f, dias_trabalho_semana: dias });
  }

  const usaCincoDias = suportados.some((f) => f.dias_trabalho_semana === 5);

  // Jornada e liminar por dia
  const infoDoDia = new Map();
  const obterInfoDoDia = (dataISO) => {
    if (infoDoDia.has(dataISO)) return infoDoDia.get(dataISO);

    const validas = regrasValidas(regras, dataISO, { ativarLiminares });
    registrar(validas);

    const jornada = jornadaSemanalNaData(regras, dataISO, ativarLiminares);
    const liminarAtiva = validas.some((r) => r.codigo === "DIARIO_8H24_SEM_ACORDO");
    const porDiaCinco = jornada / 5;

    if (usaCincoDias && porDiaCinco > limiteDiario) {
      if (liminarAtiva) {
        alertar({
          tipo: "liminar",
          mensagem: `Usando a liminar de ${porDiaCinco}h por dia para quem trabalha 5 dias (decisão provisória, ainda não julgada). Confirme com o jurídico antes de adotar.`,
        });
      } else {
        alertar({
          tipo: "jornada",
          mensagem: `Jornada de ${jornada}h exigiria ${porDiaCinco}h por dia para quem trabalha 5 dias, acima do limite de ${limiteDiario}h. Sem liminar ou acordo coletivo, essas pessoas ficam com ${limiteDiario * 5}h por semana.`,
        });
      }
    }

    const info = { jornada, liminarAtiva };
    infoDoDia.set(dataISO, info);
    return info;
  };

  // Horas de um dia de trabalho sem turno, para quem trabalha `dias` dias por semana
  const horasPara = (dias, info) => {
    if (dias === 5 && info.liminarAtiva && info.jornada / 5 > limiteDiario) {
      return info.jornada / 5;
    }
    return Math.min(limiteDiario, info.jornada / dias);
  };

  // Escolhe turno por dia, respeitando 11h de descanso e distribuindo a cobertura.
  const ultimoTurno = new Map(); // fid -> { dayIndex, fimAbs }
  const alocarTurnos = (d, dataISO, trabalhando, itens) => {
    const dIdx = diaIndex(d);
    const cobertura = new Map(turnosN.map((t) => [t.id, 0]));

    for (const f of trabalhando) {
      const nome = f.nome ?? "Um funcionário";
      const anterior = ultimoTurno.get(f.id);
      const restricaoFim =
        anterior && anterior.dayIndex === dIdx - 1 ? anterior.fimAbs : null;

      const permitidos = turnosN.filter(
        (t) => !Array.isArray(f.turnos_permitidos) || f.turnos_permitidos.includes(t.id)
      );

      if (permitidos.length === 0) {
        alertar({
          tipo: "sem_turno",
          funcionario_id: f.id,
          mensagem: `${nome} não tem nenhum turno permitido. Ajuste os turnos da pessoa.`,
        });
        itens.push({ funcionario_id: f.id, data: dataISO, tipo: "trabalho", horas: 0, turno_id: null, inicio: null, fim: null });
        continue;
      }

      const opcoes = permitidos.map((t) => {
        const iniAbs = dIdx * MIN_DIA + t.inicioMin;
        const descanso = restricaoFim === null ? Infinity : iniAbs - restricaoFim;
        return { t, iniAbs, descanso };
      });

      const validas = opcoes.filter((o) => o.descanso >= INTERJORNADA_MIN);
      let escolhida;
      if (validas.length > 0) {
        escolhida = [...validas].sort(
          (a, b) => (cobertura.get(a.t.id) - cobertura.get(b.t.id)) || (permitidos.indexOf(a.t) - permitidos.indexOf(b.t))
        )[0];
      } else {
        escolhida = [...opcoes].sort((a, b) => b.descanso - a.descanso)[0];
        const horasDescanso = Math.max(0, Math.floor(escolhida.descanso / 60));
        alertar({
          tipo: "interjornada",
          funcionario_id: f.id,
          data: dataISO,
          mensagem: `${nome} fica com ${horasDescanso}h de descanso antes do turno ${escolhida.t.nome} em ${dataISO}. O mínimo é 11h. Troque o turno ou a folga.`,
        });
      }

      cobertura.set(escolhida.t.id, cobertura.get(escolhida.t.id) + 1);
      const fimAbs = escolhida.iniAbs + escolhida.t.duracao;
      ultimoTurno.set(f.id, { dayIndex: dIdx, fimAbs });

      const horasTurno = escolhida.t.duracao / 60;
      if (horasTurno > limiteDiario) {
        alertar({
          tipo: "jornada",
          mensagem: `Turno ${escolhida.t.nome} tem ${horasTurno}h, acima do limite diário de ${limiteDiario}h.`,
        });
      }

      itens.push({
        funcionario_id: f.id,
        data: dataISO,
        tipo: "trabalho",
        horas: horasTurno,
        turno_id: escolhida.t.id,
        inicio: escolhida.t.inicio,
        fim: escolhida.t.fim,
      });
    }
  };

  // Geração dos itens
  const itens = [];
  const primeiraSegunda = segundaDaSemana(inicio);
  const usaTurnos = turnosN.length > 0;

  for (let d = inicio; d <= fim; d = addDias(d, 1)) {
    const dataISO = toISO(d);
    const semana = Math.round((segundaDaSemana(d) - primeiraSegunda) / (7 * MS_DIA));
    const info = obterInfoDoDia(dataISO);
    const dow = d.getUTCDay();

    const trabalhando = [];
    suportados.forEach((f, indice) => {
      const nFolgas = 7 - f.dias_trabalho_semana;
      const folgas = folgasDaSemana(indice, semana, nFolgas, preferirDomingo);
      if (folgas.includes(dow)) {
        itens.push({
          funcionario_id: f.id,
          data: dataISO,
          tipo: dow === 0 ? "folga_domingo" : "folga",
          horas: 0,
          turno_id: null,
          inicio: null,
          fim: null,
        });
      } else {
        trabalhando.push(f);
      }
    });

    if (usaTurnos) {
      alocarTurnos(d, dataISO, trabalhando, itens);
    } else {
      for (const f of trabalhando) {
        itens.push({
          funcionario_id: f.id,
          data: dataISO,
          tipo: "trabalho",
          horas: horasPara(f.dias_trabalho_semana, info),
          turno_id: null,
          inicio: null,
          fim: null,
        });
      }
    }
  }

  // Validação das semanas completas
  const porFuncionarioSemana = new Map();
  for (const it of itens) {
    const seg = toISO(segundaDaSemana(parseISO(it.data)));
    const chave = `${it.funcionario_id}|${seg}`;
    const acc = porFuncionarioSemana.get(chave) ?? { fid: it.funcionario_id, dias: 0, folgas: 0, horas: 0, seg };
    acc.dias += 1;
    if (it.tipo !== "trabalho") acc.folgas += 1;
    acc.horas += it.horas;
    porFuncionarioSemana.set(chave, acc);
  }

  for (const acc of porFuncionarioSemana.values()) {
    if (acc.dias !== 7) continue;

    const f = suportados.find((x) => x.id === acc.fid);
    const nome = f?.nome ?? "Um funcionário";
    const esperado = 7 - f.dias_trabalho_semana;

    if (acc.folgas !== esperado) {
      alertar({
        tipo: "descanso",
        funcionario_id: acc.fid,
        mensagem: `${nome}: semana de ${acc.seg} com ${acc.folgas} folga(s). Para ${f.dias_trabalho_semana} dia(s) de trabalho, o esperado são ${esperado}.`,
      });
    }

    const jornadaDaSemana = obterInfoDoDia(acc.seg).jornada;
    if (acc.horas > jornadaDaSemana) {
      alertar({
        tipo: "jornada",
        funcionario_id: acc.fid,
        mensagem: `${nome}: semana de ${acc.seg} com ${acc.horas}h, acima da jornada de ${jornadaDaSemana}h.`,
      });
    }
  }

  // Cobertura mínima por dia
  if (minimoPorDia > 0) {
    const trabalhandoPorDia = new Map();
    for (const it of itens) {
      if (it.tipo === "trabalho") {
        trabalhandoPorDia.set(it.data, (trabalhandoPorDia.get(it.data) ?? 0) + 1);
      }
    }
    for (let d = inicio; d <= fim; d = addDias(d, 1)) {
      const dataISO = toISO(d);
      const qtd = trabalhandoPorDia.get(dataISO) ?? 0;
      if (qtd < minimoPorDia) {
        alertar({
          tipo: "cobertura",
          data: dataISO,
          mensagem: `${dataISO}: apenas ${qtd} de ${minimoPorDia} funcionários trabalhando.`,
        });
      }
    }
  }

  return {
    periodo: { inicio: periodoInicio, fim: periodoFim, dataReferencia },
    regras_versao: [...regrasUsadas.entries()].map(([codigo, versao]) => ({ codigo, versao })),
    itens,
    alertas,
  };
}
