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
