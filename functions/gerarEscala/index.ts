// Edge Function: gerarEscala
//
// Roda com o token do próprio usuário (Authorization), então o RLS vale:
// só gera escala para empresas em que o usuário é membro.
// Não usa a chave secreta.
//
// Arquivos desta função (todos na mesma pasta):
//   index.ts   este arquivo
//   escala.js  copiado de engine/escala.js
//   regras.js  copiado de engine/regras.js

import { createClient } from "npm:@supabase/supabase-js@2";
import { gerarEscala } from "./escala.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_KEY =
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ erro: "não autenticado" }, 401);

  const body = await req.json().catch(() => null);
  if (!body) return json({ erro: "JSON inválido" }, 400);

  const { empresa_id, periodo_inicio, periodo_fim, data_referencia } = body;

  if (!empresa_id || !periodo_inicio || !periodo_fim) {
    return json({ erro: "empresa_id, periodo_inicio e periodo_fim são obrigatórios" }, 400);
  }

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: erroUser } = await sb.auth.getUser();
  if (erroUser || !userData?.user) return json({ erro: "sessão inválida" }, 401);
  const userId = userData.user.id;

  // Com RLS, só retorna se o usuário for membro da empresa
  const { data: empresa } = await sb
    .from("empresas")
    .select("id")
    .eq("id", empresa_id)
    .maybeSingle();
  if (!empresa) return json({ erro: "empresa não encontrada para este usuário" }, 403);

  const [funcRes, regrasRes, turnosRes] = await Promise.all([
    sb.from("funcionarios")
      .select("id, nome, tipo_jornada, ativo, dias_trabalho_semana, turnos_permitidos")
      .eq("empresa_id", empresa_id),
    sb.from("regras").select("codigo, versao, status, parametros, vigencia_inicio, vigencia_fim"),
    sb.from("turnos")
      .select("id, nome, inicio, fim")
      .eq("empresa_id", empresa_id)
      .eq("ativo", true),
  ]);

  if (funcRes.error || regrasRes.error || turnosRes.error) {
    return json(
      { erro: "falha ao carregar dados", detalhe: (funcRes.error ?? regrasRes.error ?? turnosRes.error)!.message },
      500
    );
  }

  // Configuração da empresa (RLS: só membros leem). Sem registro, vale o padrão.
  const { data: cfg } = await sb
    .from("configuracoes")
    .select("minimo_por_dia, preferir_folga_domingo, usar_liminar_8h24, usa_turnos")
    .eq("empresa_id", empresa_id)
    .maybeSingle();

  const configuracao = cfg ?? {
    minimo_por_dia: 1,
    preferir_folga_domingo: true,
    usar_liminar_8h24: false,
    usa_turnos: false,
  };

  // Turnos só entram no cálculo se a empresa marcou a flag.
  const turnos = configuracao.usa_turnos ? (turnosRes.data ?? []) : [];

  let resultado;
  try {
    resultado = gerarEscala({
      funcionarios: funcRes.data ?? [],
      periodoInicio: periodo_inicio,
      periodoFim: periodo_fim,
      regras: regrasRes.data ?? [],
      dataReferencia: data_referencia ?? periodo_inicio,
      ativarLiminares: configuracao.usar_liminar_8h24 ? ["DIARIO_8H24_SEM_ACORDO"] : [],
      minimoPorDia: configuracao.minimo_por_dia,
      preferirDomingo: configuracao.preferir_folga_domingo,
      turnos,
    });
  } catch (e) {
    return json({ erro: (e as Error).message }, 422);
  }

  const { data: escala, error: erroEscala } = await sb
    .from("escalas")
    .insert({
      empresa_id,
      periodo_inicio,
      periodo_fim,
      regras_versao: resultado.regras_versao,
      gerada_por: userId,
    })
    .select("id")
    .single();

  if (erroEscala) {
    return json({ erro: "falha ao salvar escala", detalhe: erroEscala.message }, 500);
  }

  const linhas = resultado.itens.map((it) => ({
    escala_id: escala.id,
    funcionario_id: it.funcionario_id,
    data: it.data,
    tipo: it.tipo,
    horas: it.horas,
    turno_id: it.turno_id ?? null,
    inicio: it.inicio ?? null,
    fim: it.fim ?? null,
  }));

  // Grava em lotes. Se algum lote falhar, remove a escala para não deixar cabeçalho sem itens.
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await sb.from("escala_itens").insert(linhas.slice(i, i + 500));
    if (error) {
      await sb.from("escalas").delete().eq("id", escala.id);
      return json({ erro: "falha ao salvar itens", detalhe: error.message }, 500);
    }
  }

  return json(
    {
      escala_id: escala.id,
      total_itens: linhas.length,
      regras_versao: resultado.regras_versao,
      alertas: resultado.alertas,
    },
    201
  );
});
