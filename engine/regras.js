// Seleção de regras por data.
//
// Regras com status "vigente" entram quando a data está dentro da vigência.
// Regras "liminar" só entram se o código estiver em `ativarLiminares`.
// Regras "pendente" e "nao_verificada" nunca entram.
//
// Datas são strings ISO "YYYY-MM-DD". A comparação de strings funciona para esse formato.

export function regrasValidas(regras, dataISO, { ativarLiminares = [] } = {}) {
  return regras.filter((r) => {
    const dentroDaVigencia =
      (!r.vigencia_inicio || r.vigencia_inicio <= dataISO) &&
      (!r.vigencia_fim || r.vigencia_fim >= dataISO);

    if (!dentroDaVigencia) return false;
    if (r.status === "vigente") return true;
    if (r.status === "liminar") return ativarLiminares.includes(r.codigo);
    return false;
  });
}

export function parametrosDe(regras, codigo) {
  const regra = regras.find((r) => r.codigo === codigo);
  return regra ? regra.parametros : null;
}
