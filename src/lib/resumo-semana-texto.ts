// O resumo da semana em texto, para o botão "Copiar resumo" — pronto para colar
// no WhatsApp (negrito com *asteriscos*). Função pura: vai para o navegador.
import type { FichaDaSemana } from "@/lib/resumo-semana"
import { intervaloDaSemana } from "@/lib/semana"

export const NOME_DA_AREA: Record<FichaDaSemana["area"], string> = { audiovisual: "Audiovisual", growth: "Growth" }

/** "+3 que a semana anterior", "−2 …", "igual à semana anterior". */
export function comparacao(total: number, anterior: number): string {
  const d = total - anterior
  if (d === 0) return "igual à semana anterior"
  return `${d > 0 ? "+" : "−"}${Math.abs(d)} que a semana anterior (${anterior})`
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function textoDaFicha(f: FichaDaSemana): string {
  const linhas = [
    `*${NOME_DA_AREA[f.area].toUpperCase()}*`,
    `✅ Entregues (aprovados): *${f.entregues.total}* — ${comparacao(f.entregues.total, f.entregues.anterior)}`,
    `🔄 Movimento: ${plural(f.movimento.criadas, "criada", "criadas")}, ${plural(f.movimento.andaram, "andou", "andaram")} de coluna, ${plural(f.movimento.ajustes, "pedido", "pedidos")} de ajuste`,
    `📂 Abertas agora: *${f.abertas.total}* (${f.abertas.colunas.filter((c) => c.demandas > 0).map((c) => `${c.label} ${c.demandas}`).join(", ") || "nenhuma"})`,
    `📅 No mês (${intervaloDaSemana(f.acumulado.mes)}): ${f.acumulado.mes.entregues} entregues, ${plural(f.acumulado.mes.criadas, "criada", "criadas")}`,
    `🗓️ No ano (${intervaloDaSemana(f.acumulado.ano)}): ${f.acumulado.ano.entregues} entregues, ${plural(f.acumulado.ano.criadas, "criada", "criadas")}`,
    `⏰ Atrasadas: ${f.atrasadas}`,
    `👀 Aguardando aprovação do cliente: ${f.aguardandoCliente.total}${f.aguardandoCliente.maisAntigos[0] ? ` (a mais antiga ${f.aguardandoCliente.maisAntigos[0].detalhe})` : ""}`,
  ]
  if (f.gravacoes) {
    linhas.push(`🎥 Gravações externas: ${plural(f.gravacoes.feitas, "feita", "feitas")}${f.gravacoes.proximas !== null ? `, ${plural(f.gravacoes.proximas, "próxima", "próximas")} nos próximos 7 dias` : ""}`)
  }
  if (f.listaEntregues.length) {
    linhas.push("", "Entregues:")
    for (const e of f.listaEntregues) linhas.push(`• ${e.codigo} — ${e.titulo}${e.detalhe ? ` (${e.detalhe})` : ""}`)
    if (f.entregues.total > f.listaEntregues.length) linhas.push(`• e mais ${f.entregues.total - f.listaEntregues.length}`)
  }
  return linhas.join("\n")
}

export function textoDoResumo(fichas: FichaDaSemana[], rotulo: string): string {
  if (!fichas.length) return ""
  const cabecalho = `📊 *Resumo da semana* — ${rotulo} (${intervaloDaSemana(fichas[0].semana)})`
  return [cabecalho, ...fichas.map(textoDaFicha)].join("\n\n")
}

// ─── Relatório de sexta (WhatsApp) ─────────────────────────────────────────────

/** Prefixo da chave na fila de saída: a fila reconhece por ele que vai a imagem do resumo. */
export const PREFIXO_RESUMO = "resumosemana:v1:"

/** Uma saída por departamento, semana e pessoa: rodar de novo não duplica. */
export const chaveDoResumo = (area: FichaDaSemana["area"], de: string, usuarioId: string) => `${PREFIXO_RESUMO}${area}:${de}:${usuarioId}`

export function lerChaveDoResumo(chave: string): { area: FichaDaSemana["area"]; de: string; usuarioId: string } | null {
  if (!chave.startsWith(PREFIXO_RESUMO)) return null
  const [area, de, usuarioId] = chave.slice(PREFIXO_RESUMO.length).split(":")
  if ((area !== "audiovisual" && area !== "growth") || !/^\d{4}-\d{2}-\d{2}$/.test(de ?? "") || !usuarioId) return null
  return { area, de, usuarioId }
}

/**
 * A legenda que vai com a imagem: curta (a do WhatsApp corta perto de 1.000
 * caracteres) e legível sozinha, se a imagem não chegar.
 */
export function legendaDoRelatorio(f: FichaDaSemana, link: string): string {
  const espera = f.aguardandoCliente
  return [
    `📊 *Resumo da semana — ${NOME_DA_AREA[f.area]}* (${intervaloDaSemana(f.semana)})`,
    `✅ *${f.entregues.total}* ${f.entregues.total === 1 ? "entregue" : "entregues"} — ${comparacao(f.entregues.total, f.entregues.anterior)}`,
    `📅 No mês: ${f.acumulado.mes.entregues} · no ano: ${f.acumulado.ano.entregues}`,
    `📂 ${f.abertas.total} abertas · ⏰ ${f.atrasadas} ${f.atrasadas === 1 ? "atrasada" : "atrasadas"} · 👀 ${espera.total} com o cliente`,
    ...(f.gravacoes ? [`🎥 ${plural(f.gravacoes.feitas, "gravação externa feita", "gravações externas feitas")}`] : []),
    "",
    `Detalhes: ${link}`,
  ].join("\n")
}
