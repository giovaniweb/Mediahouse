import { NextRequest, NextResponse } from "next/server"
import { garantirEspelhoEAvisar } from "@/lib/espelho-do-videomaker"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { calcularPeso } from "@/lib/peso-demanda"
import { STATUS_PARA_COLUNA } from "@/lib/status"
import { requireDemandaOrg } from "@/lib/org"
import { entradaDoPedidoInterno } from "@/lib/quem-aprova"
import { ehGestor } from "@/lib/papel"
import { demandaNoEscopo } from "@/lib/escopo-demanda"
import { criarComCodigoDaEmpresa } from "@/lib/codigo-demanda"
import type { Prioridade } from "@prisma/client"

type Params = { params: Promise<{ id: string }> }

// POST /api/demandas/[id]/duplicate
// Cria uma cópia da demanda com novo código, status inicial e "(Cópia)" no título
export async function POST(_req: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const { id } = await params
  const guard = await requireDemandaOrg(session, id)
  if (guard instanceof NextResponse) return guard
  const { organizacaoId } = guard
  // Duplicar copia o briefing: só vale para o card que a pessoa pode abrir.
  if (!(await demandaNoEscopo(session.user.id, organizacaoId, ehGestor(session), id))) {
    return NextResponse.json({ error: "Demanda não encontrada" }, { status: 404 })
  }

  // Busca demanda original com produtos e checklist
  const original = await prisma.demanda.findUnique({
    where: { id },
    include: {
      produtos: { select: { produtoId: true } },
      checklistItens: {
        select: { texto: true, ordem: true, grupo: true },
        orderBy: { ordem: "asc" },
      },
    },
  })

  if (!original) return NextResponse.json({ error: "Demanda não encontrada" }, { status: 404 })

  // Status inicial — a mesma regra do POST /api/demandas: a cópia é um pedido
  // novo de quem está logado, e nasce aprovada se ele é da casa.
  const entrada = await entradaDoPedidoInterno(
    { usuarioId: session.user.id, gestor: ehGestor(session) }, organizacaoId, original.prioridade === "urgente"
  )
  const statusInterno = entrada.statusInterno
  const statusVisivel = STATUS_PARA_COLUNA[statusInterno]
  const peso = calcularPeso(original.tipoVideo, original.prioridade as Prioridade)

  const nova = await criarComCodigoDaEmpresa(organizacaoId, "", (codigo) => prisma.demanda.create({
    data: {
      organizacaoId,
      codigo,
      titulo: `${original.titulo} (Cópia)`,
      descricao: original.descricao,
      departamento: original.departamento,
      // A área não vinha: a cópia de um card do Growth nascia no Audiovisual
      // (o padrão da coluna), com tipo de arte num quadro de vídeo (16/12/2026).
      area: original.area,
      tipoVideo: original.tipoVideo,
      formato: original.formato,
      detalhesEntrega: original.detalhesEntrega ?? undefined,
      linhaProjeto: original.linhaProjeto,
      linhaProjetoId: original.linhaProjetoId,
      foco: original.foco,
      marcaId: original.marcaId,
      cidade: original.cidade,
      prioridade: original.prioridade as Prioridade,
      motivoUrgencia: original.motivoUrgencia,
      statusInterno: statusInterno as Parameters<typeof prisma.demanda.create>[0]["data"]["statusInterno"],
      statusVisivel: statusVisivel as Parameters<typeof prisma.demanda.create>[0]["data"]["statusVisivel"],
      pesoDemanda: peso,
      solicitanteId: session.user.id,
      dataLimite: original.dataLimite,
      campanha: original.campanha,
      objetivo: original.objetivo,
      plataforma: original.plataforma,
      dataEvento: original.dataEvento,
      localEvento: original.localEvento,
      cobertura: original.cobertura,
      publico: original.publico,
      mensagemPrincipal: original.mensagemPrincipal,
      referencia: original.referencia,
      localGravacao: original.localGravacao,
      classificacao: original.classificacao,
      // Equipe
      videomakerId: original.videomakerId ?? undefined,
      editorId: original.editorId ?? undefined,
      // Dados do solicitante
      telefoneSolicitante: original.telefoneSolicitante ?? undefined,
      nomeSolicitante: original.nomeSolicitante ?? undefined,
      // Datas operacionais
      dataCaptacao: original.dataCaptacao ?? undefined,
      // Cliente final
      clienteFinalNome: original.clienteFinalNome ?? undefined,
      clienteFinalTelefone: original.clienteFinalTelefone ?? undefined,
      clienteFinalEmail: original.clienteFinalEmail ?? undefined,
      // Pastas Drive
      linkFolderBrutos: original.linkFolderBrutos ?? undefined,
      linkFolderFinal: original.linkFolderFinal ?? undefined,
      // linkFinal/linkBrutos/linkPostagem/linkCliente NÃO copiados — são outputs de produção
    },
  }))

  // Copiar TODOS os produtos vinculados
  if (original.produtos.length > 0) {
    await prisma.demandaProduto.createMany({
      data: original.produtos.map(p => ({ demandaId: nova.id, produtoId: p.produtoId })),
    }).catch(() => null)
  }

  // Copiar checklist (todos os itens desmarcados — começa do zero)
  if (original.checklistItens.length > 0) {
    await prisma.checklistItem.createMany({
      data: original.checklistItens.map(item => ({
        demandaId: nova.id,
        texto: item.texto,
        ordem: item.ordem,
        grupo: item.grupo,
        concluido: false,
      })),
    }).catch(e => console.error("[Duplicate] Erro ao copiar checklist:", e))
  }

  // Videomaker que trabalha por uma empresa: a cópia vai para lá também.
  if (nova.videomakerId) await garantirEspelhoEAvisar(nova.id)

  return NextResponse.json({ demanda: nova }, { status: 201 })
}
