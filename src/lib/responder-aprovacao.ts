// Responder uma aprovação de entrega: aprovar ou pedir ajuste.
//
// Existe em um lugar só porque chega por duas portas: o link do cliente
// (/aprovar/[token], sem login) e o detalhe da demanda (quem pediu, a social
// dona do pedido, gestor ou admin, logados). O que acontece depois é o mesmo —
// status do card, histórico, alerta e o aviso a quem faz a peça —, e a única
// diferença é quem respondeu. Antes este corpo morava inteiro na rota pública.
import { prisma } from "@/lib/prisma"
import { quemRecebeTudo } from "@/lib/notificados"
import { emSegundoPlano } from "@/lib/notificar"
import { resolverAlertas } from "@/lib/alertas"
import { sendWhatsappMessage } from "@/lib/whatsapp"
import type { FamiliaArte } from "@/lib/avisos-arte"
import { STATUS_PARA_COLUNA } from "@/lib/status"
import { arquivosDaVersaoReprovada, avisoDoAjuste, quemPediuOAjuste, resumoDoAjuste } from "@/lib/ajuste-da-entrega"

export type AcaoAprovacao = "aprovar" | "feedback"

export type ResultadoResposta =
  | { ok: true; status: string }
  | { ok: false; erro: string; status?: string; http: number }

export async function responderAprovacao(p: {
  aprovacao: { id: string; demandaId: string }
  organizacaoId: string
  acao: AcaoAprovacao
  comentario?: string | null
  /** Nome que o cliente digitou no link, quando digita. */
  aprovadoPor?: string | null
  /** Quem respondeu por dentro do NuFlow. Sem ele, foi o cliente pelo link. */
  usuario?: { id: string; nome: string } | null
}): Promise<ResultadoResposta> {
  const { aprovacao, organizacaoId, acao, usuario } = p
  const comentario = p.comentario?.trim() || null
  const aprovadoPor = usuario?.nome ?? (p.aprovadoPor?.trim() || null)

  const demandaAntes = await prisma.demanda.findUnique({
    where: { id: aprovacao.demandaId },
    select: { statusInterno: true, organizacaoId: true, area: true },
  })
  if (!demandaAntes || demandaAntes.organizacaoId !== organizacaoId) {
    return { ok: false, erro: "Demanda não encontrada", http: 404 }
  }

  const novoStatus = acao === "aprovar" ? "aprovado" : "feedback_solicitado"
  // Só a primeira resposta vale. Condicional no próprio UPDATE: o cliente e
  // a equipe podem responder ao mesmo tempo, e ler-depois-gravar deixava os dois.
  const gravou = await prisma.aprovacaoVideo.updateMany({
    where: { id: aprovacao.id, status: "pendente", demanda: { organizacaoId } },
    data: { status: novoStatus, aprovadoPor, comentario },
  })
  if (gravou.count === 0) {
    const atual = await prisma.aprovacaoVideo.findFirst({
      where: { id: aprovacao.id, demanda: { organizacaoId } },
      select: { status: true },
    })
    return { ok: false, erro: "Esta aprovação já foi respondida", status: atual?.status, http: 400 }
  }

  if (acao === "aprovar") {
    // Aprovado → "Para Postar". O vídeo continua no armazenamento do NuFlow.
    await prisma.demanda.update({
      where: { id: aprovacao.demandaId },
      data: { statusInterno: "aprovado", statusVisivel: "para_postar" },
    })
    await prisma.historicoStatus.create({
      data: {
        demandaId: aprovacao.demandaId,
        usuarioId: usuario?.id,
        statusAnterior: demandaAntes.statusInterno,
        statusNovo: "aprovado",
        origem: "manual",
        observacao: usuario
          ? `Entrega aprovada por ${usuario.nome} no NuFlow — aguardando postagem`
          : `Vídeo aprovado pelo cliente${aprovadoPor ? ` (${aprovadoPor})` : ""} — aguardando postagem`,
      },
    })
  } else {
    // Pedir ajuste devolve a peça para a Edição num passo só (lib/ajuste-da-
    // entrega.ts). A versão reprovada sai das entregas do card: o arquivo fica
    // no armazenamento e nesta aprovação (o "Comparar com a anterior" do link
    // do cliente o mostra), mas deixa de ser o vídeo final do card — antes era
    // preciso apagá-lo à mão para mandar a nova versão.
    const ehVideo = demandaAntes.area !== "design"
    const reprovada = await prisma.aprovacaoVideo.findUnique({ where: { id: aprovacao.id }, select: { urlVideo: true } })
    const tirar = ehVideo && reprovada
      ? arquivosDaVersaoReprovada(
          await prisma.arquivo.findMany({
            where: { demandaId: aprovacao.demandaId, tipoArquivo: "final" },
            select: { id: true, tipoArquivo: true, url: true, originalUrl: true },
          }),
          reprovada.urlVideo,
        )
      : []
    if (tirar.length > 0) {
      await prisma.arquivo.deleteMany({ where: { id: { in: tirar }, demandaId: aprovacao.demandaId, tipoArquivo: "final" } })
    }
    // O vídeo final do card passa a ser o mais recente que sobrou (ou nenhum),
    // a mesma conta do "Tirar" da ficha (rota upload-video).
    const ultimoFinal = tirar.length > 0
      ? await prisma.arquivo.findFirst({ where: { demandaId: aprovacao.demandaId, tipoArquivo: "final" }, orderBy: { sequencia: "desc" }, select: { url: true } })
      : null
    await prisma.demanda.update({
      where: { id: aprovacao.demandaId },
      data: {
        statusInterno: "ajuste_solicitado",
        statusVisivel: STATUS_PARA_COLUNA.ajuste_solicitado,
        ...(tirar.length > 0 ? { linkFinal: ultimoFinal?.url ?? null } : {}),
      },
    })
    const pedido = comentario ?? "sem detalhe"
    const volta = tirar.length > 0
      ? "Voltou para Edição; a versão reprovada saiu das entregas (segue no histórico de versões)."
      : "Voltou para Edição."
    await prisma.historicoStatus.create({
      data: {
        demandaId: aprovacao.demandaId,
        usuarioId: usuario?.id,
        statusAnterior: demandaAntes.statusInterno,
        statusNovo: "ajuste_solicitado",
        origem: "manual",
        observacao: usuario
          ? `Ajuste pedido por ${usuario.nome}: ${pedido} — ${volta}`
          : `Feedback do cliente${aprovadoPor ? ` (${aprovadoPor})` : ""}: ${comentario ?? "Ajuste solicitado"} — ${volta}`,
      },
    })
    // Por dentro, o pedido de ajuste também é uma fala na Conversa: é onde quem
    // faz a peça responde, marca alguém ou tira a dúvida sobre o que foi pedido.
    if (usuario && comentario) {
      await prisma.comentario.create({
        data: { demandaId: aprovacao.demandaId, usuarioId: usuario.id, comentario: `Pediu ajuste: ${comentario}`, origem: "aprovacao" },
      })
    }
  }

  await prisma.alertaIA.create({
    data: {
      organizacaoId,
      demandaId: aprovacao.demandaId,
      tipoAlerta: acao === "aprovar" ? "video_aprovado" : "ajuste_solicitado",
      mensagem: acao === "aprovar"
        ? usuario ? `✅ ${usuario.nome} aprovou a entrega.` : `✅ Vídeo aprovado pelo cliente${aprovadoPor ? ` (${aprovadoPor})` : ""}!`
        // Diz o que aconteceu com o card, não só o pedido: quem cuida do quadro
        // lia "pediu ajuste" e não sabia se a peça já tinha voltado para alguém.
        : `🔄 ${usuario ? usuario.nome : "O cliente"} pediu ajuste: "${resumoDoAjuste(comentario, 140) || "Sem comentário"}" — voltou para Edição.`,
      severidade: acao === "aprovar" ? "info" : "aviso",
    },
  })

  const demanda = await prisma.demanda.findUnique({
    where: { id: aprovacao.demandaId },
    include: {
      editor: { select: { nome: true, telefone: true, whatsapp: true } },
      designer: { select: { nome: true, telefone: true, whatsapp: true } },
      videomaker: { select: { nome: true, telefone: true } },
    },
  })

  if (demanda) {
    const titulo = `📋 *${demanda.codigo}* — ${demanda.titulo}`
    const ehArte = demanda.area === "design"
    const quemEdita = (ehArte ? demanda.designer?.nome : demanda.editor?.nome) ?? null
    const msgBase = acao === "aprovar"
      ? usuario
        ? `✅ *Entrega Aprovada!*\n\n${titulo}\n👤 Aprovado por: ${usuario.nome}\n\nMovido para *Para Postar*. Realize a postagem e finalize no sistema. 🎬`
        : `✅ *Vídeo Aprovado pelo Cliente!*\n\n${titulo}${aprovadoPor ? `\n👤 Aprovado por: ${aprovadoPor}` : ""}\n\nMovido para *Para Postar*. Realize a postagem e finalize no sistema. 🎬`
      : avisoDoAjuste({
          codigo: demanda.codigo, titulo: demanda.titulo, ehArte, quemEdita, comentario,
          pedidoPor: usuario ? usuario.nome : quemPediuOAjuste(aprovadoPor), porDentro: !!usuario,
        })

    const arte: FamiliaArte = acao === "aprovar" ? "aprovado" : "ajuste"
    // Uma mensagem por pessoa. Quem é gestor E edita recebia duas (a do editor
    // ia com o card, a da gestão sem, e a fila não as via como a mesma), e quem
    // respondeu por dentro recebia o eco da própria resposta.
    const chave = (t: string) => t.replace(/\D/g, "").slice(-8)
    const autor = usuario ? await prisma.usuario.findUnique({ where: { id: usuario.id }, select: { telefone: true } }).catch(() => null) : null
    const jaVai = new Set<string>(autor?.telefone ? [chave(autor.telefone)] : [])
    const quemFaz: { tel: string; rotulo: string }[] = []
    // Quem faz a peça precisa saber do ajuste: o editor no vídeo, o designer na arte.
    for (const [pessoa, rotulo] of [[demanda.editor, "wa-editor-aprovacao"], [demanda.designer, "wa-designer-aprovacao"]] as const) {
      const tel = pessoa?.whatsapp || pessoa?.telefone
      if (!tel || jaVai.has(chave(tel))) continue
      jaVai.add(chave(tel))
      quemFaz.push({ tel, rotulo })
    }

    emSegundoPlano(() => notificarGestores(msgBase, demanda.organizacaoId, arte, demanda.id, jaVai), "gestores-aprovacao")
    // A demanda mudou de estado — o que estava pendente por causa do estado
    // anterior deixa de valer. Sem isto o alerta ficava aberto para sempre.
    emSegundoPlano(() => resolverAlertas(demanda.organizacaoId, demanda.id), "resolver-alertas")

    for (const { tel, rotulo } of quemFaz) {
      emSegundoPlano(() => sendWhatsappMessage(tel, msgBase, demanda.id, demanda.organizacaoId, { arte }), rotulo)
    }

    const telVm = demanda.videomaker?.telefone
    if (acao === "aprovar" && telVm) {
      emSegundoPlano(() => sendWhatsappMessage(
        telVm,
        `✅ *Vídeo Aprovado!*\n\n${titulo}\n\nParabéns! ${usuario ? `${usuario.nome} aprovou` : "O cliente aprovou"} o vídeo. 🎬`,
        demanda.id, demanda.organizacaoId, { arte: "aprovado" }
      ), "wa-videomaker-aprovado")
    }
  }

  return { ok: true, status: novoStatus }
}

async function notificarGestores(mensagem: string, organizacaoId?: string | null, arte?: FamiliaArte, card?: string, pular?: Set<string>) {
  try {
    const gestores = await quemRecebeTudo(organizacaoId)
    const vistos = new Set(pular ?? [])
    for (const g of gestores) {
      const k = g.telefone?.replace(/\D/g, "").slice(-8)
      if (!k || vistos.has(k)) continue
      vistos.add(k)
      if (g.telefone) {
        await sendWhatsappMessage(g.telefone, mensagem, undefined, organizacaoId, { arte, aviso: "andamento", card }).catch(() => null)
      }
    }
  } catch (e) {
    console.error("[AprovacaoVideo] Falha ao notificar gestores:", e)
  }
}
