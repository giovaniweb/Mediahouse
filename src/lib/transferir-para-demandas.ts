import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import type { Prisma, Prioridade, StatusInterno } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireDemandaOrg } from "@/lib/org"
import { comOrg } from "@/lib/org-contexto"
import { permissoesEfetivas } from "@/lib/permissoes-server"
import { registrarAuditoria } from "@/lib/auditoria"
import { resolverAlertas } from "@/lib/alertas"
import { emSegundoPlano } from "@/lib/notificar"
import { STATUS_PARA_COLUNA, EVENTO_EDICAO } from "@/lib/status"
import { marcadorConclusao } from "@/lib/job-transicoes"
import { AGUARDANDO_APROVACAO, DEPARTAMENTO_COBERTURA, TIPO_COBERTURA, ehSolicitacaoDeCobertura } from "@/lib/job-fase"
import { origemDaConversao } from "@/lib/ficha-do-job"
import { contratoEfetivo, mudancaDeQuadro, quadroDoCard } from "@/lib/quadro-do-card"
import { quadroNoBanco, selectContrato } from "@/lib/quadro-do-card-server"
import { substituirConvites } from "@/lib/convites"
import { telefoneCompleto } from "@/lib/whatsapp-identidade"
import { hashTelefone } from "@/lib/whatsapp-outbox"

// "Transferir para Demandas (audiovisual)" — o caminho de volta de um card que
// caiu em Jobs por engano.
//
// Job é só entrega externa: captação feita por videomaker de fora. Quem cria o
// card escolhendo "cobertura" sem ser cobertura manda o pedido para a esteira
// errada. Transferir é o MESMO registro trocando de quadro, como a conversão de
// ida (`/api/jobs/[id]/converter`): id, briefing, arquivos, comentários e
// histórico ficam onde estão.
//
// O que a conversão antiga não fazia, e esta faz:
//   1. leva o card ao INÍCIO do fluxo de Demandas, em vez de deixá-lo numa
//      etapa da escala do videomaker que não diz nada no outro quadro;
//   2. recusa quando o Job já é de verdade — alguém de fora aceitou, ou já há
//      custo lançado. Desfazer isso calado deixaria um profissional confirmado
//      e uma conta a pagar presos a uma demanda interna;
//   3. cancela os convites ainda pendentes, para ninguém aceitar um card que
//      saiu da fila dele;
//   4. só admin e gestor podem (decidir de qual esteira é o card é gestão);
//   5. grava histórico E auditoria na mesma transação da troca.
//
// Nenhuma coluna nova: a classificação, os convites e os custos já existem.
//
// 03/12/2026 — UMA regra para "em que quadro está" (lib/quadro-do-card.ts).
// Antes, "já é Demanda" era lido só pela marca de cobertura, e o quadro olha
// primeiro o videomaker: um card de reels com videomaker EXTERNO mora em
// Gravações Externas, mas aqui "já estava em Demandas" — a tela dizia sucesso e
// o card ficava (VOP-26-0098). Agora:
//   - "já está" e "o que muda" vêm de quadroDoCard / mudancaDeQuadro;
//   - o videomaker externo SAI do card: é ele que o põe em Gravações Externas.
//     Os convites dele (pendentes e aceitos) viram `substituido` e as mensagens
//     ainda na fila saem, como no "tirar o videomaker" (substituirConvites); o
//     espelho automático é revogado pelo gatilho do banco. O editor fica;
//   - videomaker escalado e convite aceito deixam de impedir (a tela avisa
//     quem sai). Custo lançado continua impedindo: há conta a pagar;
//   - a etapa vale até a captação AGENDADA (antes de alguém gravar): o card
//     volta ao início do quadro de Demandas. Depois da captação, impede;
//   - depois de gravar, confere no banco, com a consulta dos quadros, que o
//     card está em Demandas. Se não estiver, desfaz tudo e responde erro.

type Tx = Prisma.TransactionClient

/** Decidir de qual esteira o card é: gestão, não execução. */
export const PAPEIS_QUE_TRANSFEREM = ["admin", "gestor"] as const
export function podeTransferir(papel: string | null | undefined): boolean {
  return PAPEIS_QUE_TRANSFEREM.includes(String(papel ?? "").toLowerCase() as (typeof PAPEIS_QUE_TRANSFEREM)[number])
}

export class TransferenciaInvalida extends Error {
  constructor(message: string, public status = 409, public extra: Record<string, unknown> = {}) {
    super(message)
  }
}

export type Impedimento = {
  codigo: "custo_lancado" | "etapa_avancada" | "outra_empresa"
  mensagem: string
}

/** Ainda no portão de aprovação: transferir não pula a aprovação. */
const NO_PORTAO: StatusInterno[] = ["pedido_criado", ...AGUARDANDO_APROVACAO]

/**
 * Aprovado, mas antes de alguém de fora gravar: triagem, urgência,
 * planejamento, a escala do videomaker (convite enviado, aceito ou recusado) e
 * a captação agendada. É aqui que o card errado costuma ser notado. O
 * videomaker sai junto, então a etapa dele não tem o que dizer em Demandas.
 */
const ANTES_DA_CAPTACAO: StatusInterno[] = [
  "aguardando_triagem",
  "urgencia_aprovada",
  "planejamento",
  "videomaker_notificado",
  "videomaker_aceitou",
  "videomaker_recusou",
  "captacao_agendada",
]

/**
 * Para onde o status vai — ou `null` quando a etapa já é de execução.
 *
 * O início do quadro de Demandas é o mesmo que a aprovação usa
 * (`/api/demandas/[id]/aprovar`): `aguardando_triagem`, ou `urgencia_aprovada`
 * para urgente. Quem ainda espera aprovação continua esperando — e a recusa
 * (`encerrado` na coluna de entrada, ver `foiAprovada`) continua recusa.
 */
export function statusAoTransferir(d: {
  statusInterno: StatusInterno
  statusVisivel?: string | null
  prioridade?: Prioridade | string | null
}): StatusInterno | null {
  if (NO_PORTAO.includes(d.statusInterno)) return d.statusInterno
  if (d.statusInterno === "encerrado" && d.statusVisivel === "entrada") return d.statusInterno
  if (!ANTES_DA_CAPTACAO.includes(d.statusInterno)) return null
  const urgente = d.statusInterno === "urgencia_aprovada" || d.prioridade === "urgente"
  return urgente ? "urgencia_aprovada" : "aguardando_triagem"
}

/** O que impede a transferência. Lista vazia = pode. */
export function impedimentosDaTransferencia(
  d: {
    statusInterno: StatusInterno
    statusVisivel?: string | null
    prioridade?: Prioridade | string | null
  },
  c: { custos: number }
): Impedimento[] {
  const lista: Impedimento[] = []
  if (c.custos > 0) {
    lista.push({
      codigo: "custo_lancado",
      mensagem: "Há custo lançado para esta gravação. Resolva o custo em Custos antes de transferir.",
    })
  }
  if (statusAoTransferir(d) === null) {
    lista.push({
      codigo: "etapa_avancada",
      mensagem: "Esta gravação já foi captada. A transferência só vale até a captação agendada.",
    })
  }
  return lista
}

export type AvaliacaoDaTransferencia = {
  jaEstava: boolean
  impedimentos: Impedimento[]
  convitesPendentes: number
  statusAtual: StatusInterno
  statusDestino: StatusInterno | null
  /** Como o card foi pedido antes de virar Job, quando o histórico sabe. */
  origem: { departamento: string; tipoVideo: string } | null
  /** O videomaker que sai do card ao transferir (é ele que o põe em Gravações Externas). */
  videomakerQueSai: string | null
  /** Convites aceitos que deixam de valer. */
  convitesAceitos: number
  /** O card tem a marca de cobertura: o tipo de vídeo precisa ser escolhido de novo. */
  trocaTipo: boolean
}

/**
 * Como o card era antes de virar Job. Aprovar "como Job" e "Converter em Job"
 * trocam departamento e tipo pela marca de cobertura e guardam os de antes no
 * histórico; voltar para Demandas devolve os dois, em vez de "audiovisual /
 * outro". Sem essa linha (o Job nasceu Job), não há o que devolver.
 */
async function origemDoCard(tx: Tx, demandaId: string) {
  const linha = await tx.historicoStatus.findFirst({
    where: { demandaId, observacao: { startsWith: "Convertido em Job" } },
    orderBy: { createdAt: "desc" },
    select: { observacao: true },
  })
  const origem = origemDaConversao(linha?.observacao)
  // A marca de cobertura no "antes" manteria o card em Jobs (ehSolicitacaoDeCobertura).
  if (!origem || origem.departamento === DEPARTAMENTO_COBERTURA || origem.tipoVideo === TIPO_COBERTURA) return null
  return origem
}

async function lerSituacao(tx: Tx, organizacaoId: string, demandaId: string) {
  const demanda = await tx.demanda.findFirst({
    where: { id: demandaId, organizacaoId },
    select: {
      id: true, codigo: true, area: true, statusInterno: true, statusVisivel: true, prioridade: true,
      departamento: true, tipoVideo: true, videomakerId: true, finalizadaEm: true,
      videomaker: { select: { nome: true, telefone: true, ...selectContrato(organizacaoId) } },
    },
  })
  if (!demanda) throw new TransferenciaInvalida("Não encontrado", 404)
  // O card como o quadro o enxerga: a mesma entrada de quadroDoCard que o detalhe usa.
  const card = {
    tipoVideo: demanda.tipoVideo,
    departamento: demanda.departamento,
    videomakerId: demanda.videomakerId,
    contratoVideomaker: contratoEfetivo(demanda.videomaker?.vinculos[0]?.tipoContrato, demanda.videomaker?.tipoContrato),
  }
  const agora = new Date()
  const [convitesAceitos, convitesPendentes, custos, origem] = await Promise.all([
    tx.conviteVideomaker.count({ where: { demandaId, status: "aceito" } }),
    tx.conviteVideomaker.count({ where: { demandaId, status: "pendente", expiresAt: { gt: agora } } }),
    tx.custoVideomaker.count({ where: { demandaId, organizacaoId } }),
    origemDoCard(tx, demandaId),
  ])
  return { demanda, card, convitesAceitos, convitesPendentes, custos, origem }
}

/** Prévia para a tela: o que vai acontecer, ou o que impede. Não grava nada. */
export async function avaliarTransferencia(tx: Tx, organizacaoId: string, demandaId: string): Promise<AvaliacaoDaTransferencia> {
  const s = await lerSituacao(tx, organizacaoId, demandaId)
  const jaEstava = quadroDoCard(s.card) === "demandas"
  return {
    jaEstava,
    impedimentos: jaEstava ? [] : impedimentosDaTransferencia(s.demanda, s),
    convitesPendentes: s.convitesPendentes,
    statusAtual: s.demanda.statusInterno,
    statusDestino: statusAoTransferir(s.demanda),
    origem: s.origem,
    videomakerQueSai: jaEstava ? null : s.demanda.videomaker?.nome ?? null,
    convitesAceitos: s.convitesAceitos,
    trocaTipo: ehSolicitacaoDeCobertura(s.card),
  }
}

export type ResultadoDaTransferencia = {
  jaEstava: boolean
  statusInterno: StatusInterno
  statusVisivel: string
  departamento: string | null
  tipoVideo: string | null
  convitesCancelados: number
  /** O videomaker que saiu do card, quando havia um. */
  videomakerRemovido: string | null
}

/**
 * Executa a transferência dentro do `tx` do chamador. Lança
 * `TransferenciaInvalida` (com o status HTTP) quando não pode.
 *
 * A linha da demanda é travada antes de ler: um convite aceito no mesmo
 * instante disputa a mesma trava (`lib/convites.ts`), então ou o aceite vem
 * antes e a transferência é recusada, ou a transferência vem antes e o convite
 * chega cancelado.
 */
export async function transferirParaDemandas(
  tx: Tx,
  ator: { organizacaoId: string; usuarioId: string },
  demandaId: string,
  opcoes: { tipoVideo?: string | null } = {}
): Promise<ResultadoDaTransferencia> {
  await tx.$queryRaw`SELECT id FROM demandas WHERE id=${demandaId} AND "organizacaoId"=${ator.organizacaoId} FOR UPDATE`
  const { demanda, card, custos, origem } = await lerSituacao(tx, ator.organizacaoId, demandaId)

  // Escolher "cobertura" como tipo de destino não faz sentido: cai no de antes
  // do Job, ou no neutro. O departamento volta ao de antes quando o histórico sabe.
  const tipoVideo = (opcoes.tipoVideo === TIPO_COBERTURA ? null : opcoes.tipoVideo) || origem?.tipoVideo
  const mudanca = mudancaDeQuadro(card, "demandas", { departamento: origem?.departamento ?? null, tipoVideo })

  // Já é Demanda PELA REGRA DO QUADRO: sucesso sem gravar (clique duplo, duas
  // abas). Converter duas vezes não pode fazer efeito duas vezes.
  if (mudanca.tipo === "ja_esta") {
    return {
      jaEstava: true, statusInterno: demanda.statusInterno, statusVisivel: demanda.statusVisivel,
      departamento: demanda.departamento, tipoVideo: demanda.tipoVideo, convitesCancelados: 0, videomakerRemovido: null,
    }
  }
  if (mudanca.tipo === "impossivel") {
    throw new TransferenciaInvalida(mudanca.motivo, 409, { impedimentos: [{ codigo: "outra_empresa", mensagem: mudanca.motivo }] })
  }

  const impedimentos = impedimentosDaTransferencia(demanda, { custos })
  if (impedimentos.length > 0) {
    throw new TransferenciaInvalida(impedimentos.map((i) => i.mensagem).join(" "), 409, { impedimentos })
  }

  const statusNovo = statusAoTransferir(demanda)!
  const statusVisivelNovo = STATUS_PARA_COLUNA[statusNovo]
  const mudouStatus = statusNovo !== demanda.statusInterno

  // Os convites deixam de valer: os pendentes (ninguém aceita um card que saiu
  // da fila dele) e, com o videomaker saindo, os aceitos. A mensagem do convite
  // e o aviso de mudança ainda na fila saem junto. É o mesmo "tirar o
  // videomaker" do Editar.
  const convitesCancelados = await tx.conviteVideomaker.count({ where: { demandaId, status: { in: ["pendente", "aceito"] } } })
  await substituirConvites(tx, ator.organizacaoId, demandaId, null)
  // Os avisos da gravação já na fila para quem sai do card (a confirmação do
  // aceite, por exemplo — chave grav:<id>:…) também saem: ele não é mais o
  // videomaker desta gravação. Os de outras pessoas ficam.
  const telefoneQueSai = mudanca.soltaVideomaker ? telefoneCompleto(demanda.videomaker?.telefone) : null
  if (telefoneQueSai) {
    await tx.saidaWhatsapp.updateMany({
      where: { organizacaoId: ator.organizacaoId, estado: { in: ["aguardando", "falhou"] }, telefoneHash: hashTelefone(telefoneQueSai), chave: { startsWith: `grav:${demandaId}:` } },
      data: { estado: "cancelado", pausada: false, motivo: "convite_substituido", proximaTentativa: null, revisao: { increment: 1 } },
    })
  }

  const atualizada = await tx.demanda.update({
    where: { id: demandaId, organizacaoId: ator.organizacaoId },
    data: {
      departamento: mudanca.departamento,
      tipoVideo: mudanca.tipoVideo,
      ...(mudanca.soltaVideomaker ? { videomakerId: null } : {}),
      statusInterno: statusNovo,
      statusVisivel: statusVisivelNovo,
      ...marcadorConclusao(demanda, statusVisivelNovo),
    },
  })

  // A garantia: o card está em Demandas pela MESMA consulta que monta os
  // quadros. Se não estiver, a transação inteira desfaz.
  if ((await quadroNoBanco(tx, ator.organizacaoId, demandaId)) !== "demandas") {
    throw new TransferenciaInvalida("O card não saiu de Gravações Externas. Nada foi gravado; avise o suporte.", 500)
  }

  const videomakerRemovido = mudanca.soltaVideomaker ? demanda.videomaker?.nome ?? "o videomaker" : null
  const de = `${demanda.departamento ?? "—"} / ${demanda.tipoVideo ?? "—"}`
  const partes = [`Transferido de Gravações Externas para Demandas (audiovisual) — antes: ${de}`]
  if (origem && ehSolicitacaoDeCobertura(card)) partes.push(`voltou como foi pedido (${mudanca.departamento} / ${mudanca.tipoVideo})`)
  if (videomakerRemovido) partes.push(`${videomakerRemovido} saiu do card`)
  if (mudouStatus) partes.push(`voltou ao início do quadro de Demandas`)
  if (convitesCancelados > 0) partes.push(`${convitesCancelados} convite(s) cancelado(s)`)

  await tx.historicoStatus.create({
    data: {
      demandaId,
      statusAnterior: demanda.statusInterno,
      // Se a etapa mudou, a linha é uma transição de verdade — as métricas de
      // tempo por etapa leem `statusNovo`. Se não mudou, é edição de campo.
      statusNovo: mudouStatus ? statusNovo : EVENTO_EDICAO,
      usuarioId: ator.usuarioId,
      origem: "manual",
      observacao: partes.join("; "),
    },
  })

  await registrarAuditoria(tx, ator, {
    acao: "demanda.transferir",
    recurso: "demanda",
    recursoId: demandaId,
    correlationId: randomUUID(),
    antes: { campos: ["departamento", "tipoVideo", "status", ...(videomakerRemovido ? ["videomakerId"] : [])] },
    depois: { operacao: "editar", alterados: convitesCancelados },
  })

  return {
    jaEstava: false,
    statusInterno: atualizada.statusInterno,
    statusVisivel: atualizada.statusVisivel,
    departamento: atualizada.departamento,
    tipoVideo: atualizada.tipoVideo,
    convitesCancelados,
    videomakerRemovido,
  }
}

type Sessao = { user: { id: string; organizacaoId?: string | null } }

/**
 * A rota inteira, compartilhada por `/api/jobs/[id]/transferir` e pelo ramo
 * `para: "demanda"` de `/api/jobs/[id]/converter` — dois caminhos com a mesma
 * regra, para a conversão antiga não virar atalho que pula o bloqueio.
 */
export async function responderTransferencia(
  session: Sessao,
  demandaId: string,
  body: { confirmar?: unknown; tipoVideo?: unknown }
): Promise<NextResponse> {
  const guard = await requireDemandaOrg(session, demandaId)
  if (guard instanceof NextResponse) return guard
  const { organizacaoId } = guard

  const vinculo = await permissoesEfetivas(session.user.id, organizacaoId)
  // Fail-closed, como a guarda de transição.
  if (!vinculo) {
    return NextResponse.json({ error: "Não foi possível determinar suas permissões nesta empresa." }, { status: 403 })
  }
  if (!podeTransferir(vinculo.papel)) {
    return NextResponse.json({ error: "Só admin ou gestor pode transferir uma gravação para Demandas." }, { status: 403 })
  }
  // A tela sempre pergunta antes; a rota não aceita o clique sem a resposta.
  if (body.confirmar !== true) {
    return NextResponse.json({ error: "Confirme a transferência." }, { status: 400 })
  }
  const tipoVideo = typeof body.tipoVideo === "string" ? body.tipoVideo.slice(0, 80) : null

  try {
    const r = await comOrg(organizacaoId, () =>
      prisma.$transaction((tx) => transferirParaDemandas(tx, { organizacaoId, usuarioId: session.user.id }, demandaId, { tipoVideo }))
    )
    // A etapa mudou: alerta de prazo ou de escala do Job antigo deixa de valer.
    if (!r.jaEstava) {
      emSegundoPlano(() => comOrg(organizacaoId, () => resolverAlertas(organizacaoId, demandaId)), "resolver-alertas")
    }
    return NextResponse.json({ fluxo: "demanda", ...r })
  } catch (e) {
    if (e instanceof TransferenciaInvalida) {
      return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status })
    }
    throw e
  }
}
