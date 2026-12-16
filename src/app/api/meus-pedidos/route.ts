import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getOrgId, semOrg } from "@/lib/org"
import { ehGestor } from "@/lib/papel"
import { hojeEmSaoPaulo } from "@/lib/datas"
import { contratoEfetivo, quadroDoCard } from "@/lib/quadro-do-card"
import { selectContrato } from "@/lib/quadro-do-card-server"
import { podeAprovarEntrega, SELECT_PESSOAS_DA_ENTREGA } from "@/lib/quem-aprova"
import { resumoDoPedido } from "@/lib/meus-pedidos"
import { ajusteEmAberto } from "@/lib/ajuste-da-entrega"
import type { Prisma } from "@prisma/client"

// Quantos encerrados a tela mostra; os abertos vêm todos.
const ENCERRADOS = 20

// GET /api/meus-pedidos — o que a pessoa logada pediu, com o andamento em
// palavras (lib/meus-pedidos.ts). É a tela "Meus Pedidos" do solicitante.
//
// O filtro é `solicitanteId` = a própria pessoa, nesta empresa: só o que ela
// pediu, seja qual for o papel. O `select` é uma allowlist; o que entra só para
// montar o resumo (status interno, histórico, pessoas, contrato) não sai cru.
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return semOrg()

  const select = {
    ...SELECT_PESSOAS_DA_ENTREGA,
    id: true, codigo: true, titulo: true, clienteFinalNome: true,
    statusVisivel: true, statusInterno: true, dataLimite: true,
    createdAt: true, updatedAt: true, finalizadaEm: true,
    tipoVideo: true, departamento: true, tipoGravacao: true, edicaoPor: true,
    // Sobrepõe o `videomaker` de SELECT_PESSOAS_DA_ENTREGA, mantendo o usuarioId dele.
    videomakerId: true, videomaker: { select: { nome: true, usuarioId: true, ...selectContrato(organizacaoId) } },
    dataCaptacao: true, dataEvento: true, localGravacao: true, localEvento: true,
    historicos: { select: { statusNovo: true, createdAt: true }, orderBy: { createdAt: "asc" as const }, take: 200 },
    // A versão que espera resposta — a mesma que /responder-entrega aprova.
    aprovacoesVideo: { where: { status: "pendente" as const }, select: { id: true }, take: 1 },
  } satisfies Prisma.DemandaSelect

  const meus: Prisma.DemandaWhereInput = { organizacaoId, solicitanteId: session.user.id }
  const fechado: Prisma.DemandaWhereInput = {
    OR: [{ statusVisivel: "finalizado" }, { statusInterno: { in: ["encerrado", "expirado"] } }],
  }
  const [abertos, encerrados, totalEncerrados] = await Promise.all([
    prisma.demanda.findMany({ where: { AND: [meus, { NOT: fechado }] }, select, orderBy: { createdAt: "desc" } }),
    prisma.demanda.findMany({ where: { AND: [meus, fechado] }, select, orderBy: { updatedAt: "desc" }, take: ENCERRADOS }),
    prisma.demanda.count({ where: { AND: [meus, fechado] } }),
  ])

  // As duas últimas versões de cada card: se a anterior voltou com ajuste, a
  // pendente é a resposta a ele; se a última voltou, o ajuste espera a nova
  // versão (lib/ajuste-da-entrega.ts). Uma consulta só para a lista inteira.
  const ids = [...abertos, ...encerrados].map((d) => d.id)
  const versoes = ids.length === 0 ? [] : await prisma.aprovacaoVideo.findMany({
    where: { demandaId: { in: ids }, demanda: { organizacaoId } },
    select: { demandaId: true, status: true, comentario: true, aprovadoPor: true, updatedAt: true },
    orderBy: { createdAt: "desc" },
  })
  const ultimasDe = new Map<string, typeof versoes>()
  for (const v of versoes) {
    const lista = ultimasDe.get(v.demandaId) ?? []
    if (lista.length < 2) ultimasDe.set(v.demandaId, [...lista, v])
  }

  const hoje = hojeEmSaoPaulo()
  const quem = { usuarioId: session.user.id, gestor: ehGestor(session) }
  const pedidos = [...abertos, ...encerrados].map((d) => {
    const contratoVideomaker = d.videomaker ? contratoEfetivo(d.videomaker.vinculos[0]?.tipoContrato, d.videomaker.tipoContrato) : null
    const resumo = resumoDoPedido({
      ...d,
      videomaker: d.videomaker ? { nome: d.videomaker.nome } : null,
      ehGravacao: quadroDoCard({ ...d, contratoVideomaker }) === "jobs",
      podeAprovar: podeAprovarEntrega(quem, d),
      entregaPendente: d.aprovacoesVideo.length > 0,
      novaVersaoDoAjuste: ultimasDe.get(d.id)?.[0]?.status === "pendente" && ultimasDe.get(d.id)?.[1]?.status === "feedback_solicitado",
      ajustePedidoEm: ajusteEmAberto({ statusInterno: d.statusInterno, ultima: ultimasDe.get(d.id)?.[0] })?.quando ?? null,
    }, hoje)
    return {
      id: d.id, codigo: d.codigo, titulo: d.titulo, cliente: d.clienteFinalNome?.trim() || null,
      prazo: d.dataLimite, criadoEm: d.createdAt, atualizadoEm: d.updatedAt, entregueEm: d.finalizadaEm,
      ...resumo,
    }
  })

  return NextResponse.json({ pedidos, totalEncerrados }, { headers: { "Cache-Control": "private, no-store" } })
}
