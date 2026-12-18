import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getOrgId, semOrg } from "@/lib/org"
import { dataDaEntrega, estadoDaEntrega, resumirEntregas } from "@/lib/entrega-executor"
import { diariaDaEmpresa } from "@/lib/videomaker-vinculo"
import { podeVerVideomaker } from "@/lib/videomakers-da-rede"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return semOrg()

  const { id } = await params

  // O perfil é da rede; a diária é do vínculo desta empresa.
  const perfil = await prisma.videomaker.findUnique({
    where: { id },
    select: { id: true, nome: true },
  })
  if (!perfil) return NextResponse.json({ error: "Videomaker não encontrado" }, { status: 404 })
  // Sem a rede (módulo "rede"), o perfil de quem não é da empresa não abre:
  // só o de quem tem vínculo aqui ou já está num card daqui.
  if (!(await podeVerVideomaker(organizacaoId, id))) return NextResponse.json({ error: "Videomaker não encontrado" }, { status: 404 })
  const videomaker = { ...perfil, valorDiaria: await diariaDaEmpresa(id, organizacaoId) }

  // All demands
  const demandas = await prisma.demanda.findMany({
    where: { videomakerId: id, organizacaoId },
    select: {
      id: true,
      statusVisivel: true,
      statusInterno: true,
      createdAt: true,
      updatedAt: true,
      producaoConcluidaEm: true,
      entregueParaAprovacaoEm: true,
      tipoVideo: true,
      classificacao: true,
    },
  })

  const totalDemandas = demandas.length
  // Concluída = entregue por quem produziu (Giovani, 16/12/2026): a parte
  // dele acaba quando a peça vai para aprovar. A contagem separa "Entregue,
  // aguardando aprovação" de "Aprovado". Card antigo em Concluído sem data
  // nenhuma conta como aprovado — era o critério daqui antes do #170, e tirar
  // esses cards derrubou o total de quem tinha histórico antigo (Alan: 52).
  const concluidas = demandas.filter((d) => ["aprovado", "aguardando_aprovacao"].includes(estadoDaEntrega(d)))
  const { aprovadas, aguardandoAprovacao } = resumirEntregas(demandas)
  const concluidasCount = concluidas.length
  const taxaConclusao = totalDemandas > 0 ? Math.round((concluidasCount / totalDemandas) * 100) : 0

  // Tempo médio até a entrega, só com data conhecida.
  let totalDias = 0, comData = 0
  for (const d of concluidas) {
    const entrega = dataDaEntrega(d)
    if (!entrega) continue
    totalDias += Math.floor((entrega.getTime() - d.createdAt.getTime()) / (1000 * 60 * 60 * 24))
    comData++
  }
  const tempoMedioDias = comData > 0 ? Math.round(totalDias / comData) : 0

  // Costs
  const custos = await prisma.custoVideomaker.aggregate({
    where: { videomakerId: id, organizacaoId },
    _sum: { valor: true },
    _count: true,
  })
  const custoTotal = custos._sum.valor ?? 0
  const custoMedioPorVideo = concluidasCount > 0 ? custoTotal / concluidasCount : 0

  // Monthly performance (last 6 months)
  const now = new Date()
  const performanceMensal = []
  for (let i = 5; i >= 0; i--) {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59)
    const monthStr = monthDate.toISOString().slice(0, 7)

    const monthDemandas = demandas.filter((d) => d.createdAt >= monthDate && d.createdAt <= monthEnd)
    const monthConcluidas = monthDemandas.filter((d) => ["aprovado", "aguardando_aprovacao"].includes(estadoDaEntrega(d)))

    performanceMensal.push({
      month: monthStr,
      total: monthDemandas.length,
      concluidas: monthConcluidas.length,
      taxa: monthDemandas.length > 0 ? Math.round((monthConcluidas.length / monthDemandas.length) * 100) : 0,
    })
  }

  // B2C/B2B breakdown
  const b2cCount = demandas.filter((d) => d.classificacao === "b2c").length
  const b2bCount = demandas.filter((d) => d.classificacao === "b2b").length

  // By type
  const porTipo: Record<string, number> = {}
  for (const d of demandas) {
    porTipo[d.tipoVideo] = (porTipo[d.tipoVideo] || 0) + 1
  }

  return NextResponse.json({
    videomaker,
    totalDemandas,
    concluidas: concluidasCount,
    aprovadas,
    aguardandoAprovacao,
    taxaConclusao,
    tempoMedioDias,
    custoTotal,
    custoMedioPorVideo,
    performanceMensal,
    metaPerformance: 80,
    acimaDaMeta: taxaConclusao >= 80,
    b2cCount,
    b2bCount,
    porTipo,
  })
}
