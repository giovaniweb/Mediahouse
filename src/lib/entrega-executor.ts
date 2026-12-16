import type { StatusInterno } from "@prisma/client"
import { COLUNAS_PRODUCAO_CONCLUIDA, producaoConcluida } from "@/lib/status"

// ── Entregue, aguardando aprovação ──────────────────────────────────────────
// Giovani, 16/12/2026: "O videomaker fez e colocou para aprovação. Muitas
// vezes a pessoa não vai lá e aprova, e isso fica na carga do videomaker, como
// se ele não tivesse finalizado o processo."
//
// A parte de quem produz (videomaker, editor) acaba quando a peça vai para
// aprovar. Daí em diante a pendência é de quem aprova — e essa pessoa já é
// cobrada todo dia útil (lib/cobranca-solicitante.ts, etapa "aprovar").
//
// Duas datas, dois públicos:
//   • `entregueParaAprovacaoEm` — entrega de quem produz: carga, prazos e
//     produtividade do videomaker e do editor;
//   • `producaoConcluidaEm` (#170) — aprovação do cliente: relatórios de prazo
//     do departamento e cobrança de quem aprova.
// As duas são gravadas por gatilho no banco (migrations 20261210000000 e
// 20261216000000). Ajuste pedido limpa a entrega: o trabalho volta para a
// carga do editor e a entrega seguinte grava a data nova.

/** A peça está com quem aprova: entregue por quem produz, ainda sem aprovação. */
export const STATUS_ENTREGUE_PARA_APROVACAO: StatusInterno[] = ["edicao_finalizada", "revisao_pendente"]

const entregueParaAprovar = (statusInterno?: string | null) =>
  (STATUS_ENTREGUE_PARA_APROVACAO as string[]).includes(statusInterno ?? "")

/**
 * Trabalho de quem produz ainda em aberto: o que pesa na carga e pode cobrar
 * prazo do videomaker e do editor. Fora: aprovado pelo cliente (Para Postar,
 * Concluído) e entregue aguardando aprovação.
 */
export function trabalhoDoExecutorAberto(d: { statusVisivel?: string | null; statusInterno?: string | null }): boolean {
  return !producaoConcluida(d) && !entregueParaAprovar(d.statusInterno)
}

/**
 * Filtro Prisma de `trabalhoDoExecutorAberto`. Vai dentro de um `AND` para não
 * colidir com outro filtro de `statusInterno` de quem o usa.
 */
export const TRABALHO_DO_EXECUTOR_EM_ABERTO = {
  AND: [
    { statusVisivel: { notIn: COLUNAS_PRODUCAO_CONCLUIDA } },
    { statusInterno: { notIn: STATUS_ENTREGUE_PARA_APROVACAO } },
  ],
}

export type EstadoEntrega = "aprovado" | "aguardando_aprovacao" | "em_aberto" | "cancelado"

type CardEntrega = {
  statusVisivel?: string | null
  statusInterno?: string | null
  producaoConcluidaEm?: Date | string | null
  entregueParaAprovacaoEm?: Date | string | null
}

/**
 * Onde o card está para quem o produziu.
 *   • aprovado — o cliente aprovou (data da aprovação, ou card antigo em Para
 *     Postar/Concluído que não tem data nenhuma: os 52 de março do Alan);
 *   • aguardando_aprovacao — entregue, falta quem aprova;
 *   • cancelado — encerrado sem aprovação: não é entrega (#170);
 *   • em_aberto — ainda com quem produz.
 */
export function estadoDaEntrega(d: CardEntrega): EstadoEntrega {
  if (d.producaoConcluidaEm) return "aprovado"
  if (d.statusInterno === "encerrado") return "cancelado"
  if (producaoConcluida(d)) return "aprovado"
  if (d.entregueParaAprovacaoEm || entregueParaAprovar(d.statusInterno)) return "aguardando_aprovacao"
  return "em_aberto"
}

/** Data da entrega de quem produziu: a ida para aprovação ou, sem ela, a aprovação. */
export function dataDaEntrega(d: CardEntrega): Date | null {
  const v = d.entregueParaAprovacaoEm ?? d.producaoConcluidaEm
  return v ? new Date(v) : null
}

export type ResumoEntregas = { entregues: number; aprovadas: number; aguardandoAprovacao: number }

/** Contagem separada de "Entregue, aguardando aprovação" e "Aprovado". */
export function resumirEntregas(cards: CardEntrega[]): ResumoEntregas {
  let aprovadas = 0, aguardandoAprovacao = 0
  for (const d of cards) {
    const e = estadoDaEntrega(d)
    if (e === "aprovado") aprovadas++
    else if (e === "aguardando_aprovacao") aguardandoAprovacao++
  }
  return { entregues: aprovadas + aguardandoAprovacao, aprovadas, aguardandoAprovacao }
}
