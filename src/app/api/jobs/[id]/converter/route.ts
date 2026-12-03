import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { requireDemandaOrg } from "@/lib/org"
import { permissoesEfetivas } from "@/lib/permissoes-server"
import { EVENTO_EDICAO } from "@/lib/status"
import { comOrg } from "@/lib/org-contexto"
import { descricaoDaConversao, type FluxoDoRegistro } from "@/lib/job-fase"
import { contratoEfetivo, mudancaDeQuadro } from "@/lib/quadro-do-card"
import { quadroNoBanco, selectContrato } from "@/lib/quadro-do-card-server"
import { responderTransferencia } from "@/lib/transferir-para-demandas"

// POST /api/jobs/[id]/converter — move o registro entre o fluxo de Demandas e o
// de Jobs (cobertura).
//
// NÃO DUPLICA NADA. É um UPDATE de dois campos no mesmo registro: id,
// solicitante, briefing, arquivos, comentários, histórico, datas e responsáveis
// continuam intocados. A classificação já existia e já era o que o quadro de
// Jobs consulta (`ehSolicitacaoDeCobertura`); converter é virar essa chave.
//
// Por que aqui e não em /api/demandas: a rota decide de que fluxo o registro é,
// e isso é regra do módulo de Jobs. O módulo de Demandas segue sem saber que
// esta conversão existe.
//
// 03/12/2026: "já está" e "o que muda" vêm da regra do quadro
// (lib/quadro-do-card.ts, mudancaDeQuadro), a mesma que monta os quadros. Antes
// era só a marca de cobertura, e um card com videomaker podia ouvir "já estava"
// sem estar. Depois de gravar, a rota confere no banco que o card está em
// Gravações Externas; se não estiver, desfaz e responde erro.

type Params = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const { id } = await params
  const guard = await requireDemandaOrg(session, id)
  if (guard instanceof NextResponse) return guard
  const { organizacaoId } = guard

  const body = await req.json().catch(() => ({}))
  const para = body.para as FluxoDoRegistro | undefined
  if (para !== "job" && para !== "demanda") {
    return NextResponse.json({ error: 'Destino inválido: use "job" ou "demanda".' }, { status: 400 })
  }

  // Job → Demanda tem regra própria (status, bloqueios, convites, auditoria,
  // só gestão) em /api/jobs/[id]/transferir. Este ramo passa pela MESMA regra:
  // a conversão antiga não pode virar o atalho que pula o bloqueio.
  if (para === "demanda") return responderTransferencia(session, id, body)

  const [vinculo, demanda] = await Promise.all([
    permissoesEfetivas(session.user.id, organizacaoId),
    prisma.demanda.findFirst({
      where: { id, organizacaoId },
      select: {
        id: true, area: true, statusInterno: true, departamento: true, tipoVideo: true, videomakerId: true,
        videomaker: { select: selectContrato(organizacaoId) },
      },
    }),
  ])

  // Fail-closed, como a guarda de transição.
  if (!vinculo) {
    return NextResponse.json({ error: "Não foi possível determinar suas permissões nesta empresa." }, { status: 403 })
  }
  if (!demanda) return NextResponse.json({ error: "Não encontrado" }, { status: 404 })

  // Reclassificar decide de qual esteira o registro é: é ato de gestão, não de
  // execução. Quem edita demanda também pode, porque são os mesmos campos que
  // ele já altera pelo formulário.
  const ehGestao = vinculo.papel === "admin" || vinculo.papel === "gestor"
  if (!ehGestao && !vinculo.permissoes.editarDemanda) {
    return NextResponse.json({ error: "Você não tem permissão para converter." }, { status: 403 })
  }

  // Cobertura é operação audiovisual. Uma peça de Growth (area=design) tem
  // outro quadro e outro time — mandá-la para Jobs a faria sumir do lugar onde
  // é acompanhada.
  if (demanda.area !== "audiovisual") {
    return NextResponse.json(
      { error: "Só demandas de audiovisual podem virar gravação externa. Esta é de Growth/design." },
      { status: 400 }
    )
  }

  const card = {
    tipoVideo: demanda.tipoVideo,
    departamento: demanda.departamento,
    videomakerId: demanda.videomakerId,
    contratoVideomaker: contratoEfetivo(demanda.videomaker?.vinculos[0]?.tipoContrato, demanda.videomaker?.tipoContrato),
  }
  const mudanca = mudancaDeQuadro(card, "jobs")

  // Já está em Gravações Externas PELA REGRA DO QUADRO: sucesso sem gravar nem
  // duplicar histórico (§53). Converter duas vezes não pode fazer efeito duas vezes.
  if (mudanca.tipo === "ja_esta") return NextResponse.json({ fluxo: "job", jaEstava: true })
  if (mudanca.tipo === "impossivel") return NextResponse.json({ error: mudanca.motivo }, { status: 409 })

  const anterior = { departamento: demanda.departamento, tipoVideo: demanda.tipoVideo }

  // Update + histórico na mesma transação: um registro reclassificado sem
  // rastro é exatamente o que o §27 proíbe. A linha é travada para a conferência
  // final valer contra uma escala de videomaker no mesmo instante.
  const r = await comOrg(organizacaoId, () => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM demandas WHERE id=${id} AND "organizacaoId"=${organizacaoId} FOR UPDATE`
    const atualizada = await tx.demanda.update({
      where: { id, organizacaoId },
      data: { departamento: mudanca.departamento, tipoVideo: mudanca.tipoVideo },
    })
    // A garantia: está em Gravações Externas pela consulta que monta os quadros.
    if ((await quadroNoBanco(tx, organizacaoId, id)) !== "jobs") throw new NaoMudouDeQuadro()
    await tx.historicoStatus.create({
      data: {
        demandaId: id,
        // O status não muda: converter é trocar de esteira, não de etapa.
        statusAnterior: demanda.statusInterno,
        // EVENTO_EDICAO em vez de um marcador novo: departamento e tipoVideo
        // SÃO campos, e as duas timelines (Job e Demanda) já sabem renderizar
        // este marcador usando a observação como texto.
        statusNovo: EVENTO_EDICAO,
        usuarioId: session.user.id,
        origem: "manual",
        // Guarda de onde veio — é a única coisa que a troca apaga.
        observacao: descricaoDaConversao(anterior, "job"),
      },
    })
    return atualizada
  })).catch((e) => {
    if (e instanceof NaoMudouDeQuadro) return null
    throw e
  })
  if (!r) {
    return NextResponse.json({ error: "O card não foi para Gravações Externas. Nada foi gravado; avise o suporte." }, { status: 500 })
  }

  return NextResponse.json({
    fluxo: "job",
    jaEstava: false,
    departamento: r.departamento,
    tipoVideo: r.tipoVideo,
  })
}

class NaoMudouDeQuadro extends Error {}
