import { recorteMetricas } from "@/lib/metricas-recorte"
import { metricasOperacionais } from "@/lib/metricas-operacionais"
import { gargalosPorEtapa } from "@/lib/gargalos"
import { NextResponse, type NextRequest } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { vinculosDaEmpresa } from "@/lib/editor-vinculo"
import { calcularCargaTotal, avaliarSobrecarga } from "@/lib/peso-demanda"
import { getOrgId, semOrg } from "@/lib/org"
import { inicioDoDia } from "@/lib/datas"
import { PRODUCAO_EM_ABERTO, STATUS_PRAZO_PAUSADO } from "@/lib/status"
import { STATUS_ENTREGUE_PARA_APROVACAO, trabalhoDoExecutorAberto } from "@/lib/entrega-executor"
import { painelGrowth, painelSocial } from "@/lib/dashboard-departamento"
import { lerDepartamento } from "@/lib/painel-departamento"

// GET /api/dashboard/metrics?departamento=audiovisual|growth|social
// Sem o parâmetro, Audiovisual: era o único que o dashboard mostrava.
export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return semOrg()

  const departamento = lerDepartamento(req.nextUrl.searchParams.get("departamento"))
  if (!departamento) return NextResponse.json({ error: "Departamento inválido" }, { status: 400 })

  if (departamento === "growth") {
    const [growth, operacional, gargalos] = await Promise.all([
      painelGrowth(organizacaoId),
      metricasOperacionais(organizacaoId, recorteMetricas(new URLSearchParams({ periodo: "mes", area: "design" }))),
      gargalosPorEtapa(organizacaoId, new Date(), "growth"),
    ])
    return NextResponse.json({ departamento, growth, operacional, gargalos })
  }
  if (departamento === "social") {
    return NextResponse.json({ departamento, social: await painelSocial(organizacaoId) })
  }

  const [
    urgentesAtivas,
    emEdicao,
    aguardandoAprovacao,
    paraPostar,
    atrasadas,
    alertasAtivos,
    editores,
    operacional,
    gargalos,
  ] = await Promise.all([
    prisma.demanda.count({
      where: {
        area: "audiovisual", organizacaoId,
        prioridade: "urgente",
        ...PRODUCAO_EM_ABERTO,
      },
    }),
    prisma.demanda.count({ where: { area: "audiovisual", organizacaoId, statusVisivel: "edicao" } }),
    prisma.demanda.count({ where: { area: "audiovisual", organizacaoId, statusVisivel: "aprovacao" } }),
    prisma.demanda.count({ where: { area: "audiovisual", organizacaoId, statusVisivel: "para_postar" } }),
    // A mesma regra de ?atrasadas=1, para onde o card leva: prazo suspenso na
    // aprovação e na postagem. Antes contava essas também, e o card dizia um
    // número e o quadro mostrava outro.
    prisma.demanda.count({
      where: {
        area: "audiovisual", organizacaoId,
        dataLimite: { lt: inicioDoDia() },
        statusVisivel: { notIn: STATUS_PRAZO_PAUSADO as never[] },
      },
    }),
    prisma.alertaIA.findMany({
      where: { status: "ativo", organizacaoId },
      include: { demanda: { select: { id: true, titulo: true, codigo: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.editor.findMany({
      // Ativo NESTA empresa: o status mora no vínculo desde a Fase B, então
      // quem está inativo aqui some da métrica mesmo estando ativo em outra.
      where: { vinculos: { some: { organizacaoId, status: "ativo" } } },
      include: {
        demandas: {
          // Carga do editor: aprovado pelo cliente já saiu da mão dele, e o
          // entregue aguardando aprovação também (16/12/2026) — esse vem junto
          // só para a contagem separada.
          where: { organizacaoId, area: "audiovisual", ...PRODUCAO_EM_ABERTO },
          select: { pesoDemanda: true, statusVisivel: true, statusInterno: true },
        },
      },
    }),
    metricasOperacionais(organizacaoId, recorteMetricas(new URLSearchParams({ periodo: "mes", area: "audiovisual" }))),
    gargalosPorEtapa(organizacaoId),
  ])
  const concluidasMes = operacional.entregaveis

  // Carga do vínculo desta empresa. O `tsc` foi quem achou este uso: a consulta
  // não tinha `select`, então trazia todas as colunas do perfil e o auditor não
  // tinha nome nenhum para marcar. Auditor estático não enxerga select implícito.
  const cargasEd = await vinculosDaEmpresa(editores.map((e) => e.id), organizacaoId)
  const cargaEditores = editores.map((editor) => {
    const limite = cargasEd.get(editor.id)?.cargaLimite ?? 5
    const emAberto = editor.demandas.filter(trabalhoDoExecutorAberto)
    return {
      id: editor.id,
      nome: editor.nome,
      cargaAtual: emAberto.length,
      cargaLimite: limite,
      status: avaliarSobrecarga(calcularCargaTotal(emAberto), limite),
      aguardandoAprovacao: editor.demandas.filter((d) => (STATUS_ENTREGUE_PARA_APROVACAO as string[]).includes(d.statusInterno)).length,
    }
  })

  return NextResponse.json({
    departamento,
    operacional,
    metricas: {
      demandasAtivas: operacional.ativas,
      urgentesHoje: urgentesAtivas,
      concluidasMes, // vídeos individuais entregues neste mês
      prazoCritico: atrasadas,
      emEdicao,
      aguardandoAprovacao,
      paraPostar,
      editoresAtivos: editores.length,
    },
    alertasAtivos,
    cargaEditores,
    gargalos,
  })
}
