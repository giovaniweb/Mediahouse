import { ehEdicaoDaGravacao, ehTipoDeGravacao, statusAoGravarMaterial } from "@/lib/etapas-da-gravacao"
import { guardaDoCard, podeTrocarLinksDoMaterial, SEM_PERMISSAO_DE_ENVIO } from "@/lib/quem-envia-arquivo"
import { ACOES_DO_VIDEOMAKER } from "@/lib/job-transicoes"
import { veNotaDoVideomaker } from "@/lib/permissoes-server"
import { emitirConvite, ConviteInvalido, substituirConvites } from "@/lib/convites"
import { requireAcesso } from "@/lib/acesso"
import { marcadorConclusao } from "@/lib/job-transicoes"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { registrarServicoPendente } from "@/lib/custo-servico"
import { videomakerPedeNota } from "@/lib/videomaker-pede-nota"
import { STATUS_PARA_COLUNA } from "@/lib/status"
import { sendWhatsappMessage, templates, getWhatsappConfig } from "@/lib/whatsapp"
import { resolveParaVideomaker, resolveParaEditor } from "@/lib/equipe-resolver"
import { FORA_DA_REDE, pessoaDoSlotLiberada } from "@/lib/videomakers-da-rede"
import { getOrgId, semOrg, pertenceAOrg } from "@/lib/org"
import { requireDemandaAcesso, espelhoDoCard, projecaoDoEspelho, SELECT_ESPELHO } from "@/lib/compartilhamento"
import { lerResponsaveisDoBody, validarResponsaveis, setResponsaveis } from "@/lib/responsaveis"
import { emSegundoPlano } from "@/lib/notificar"
import { validarPrazo, mesmoDia, formatarDataCurta } from "@/lib/datas"
import { erroDeCampo } from "@/lib/erros-api"
import { marcaDoPedido } from "@/lib/criar-demanda"
import { registrarEdicao, registrarTrocaResponsavel, registrarTrocaExecutor } from "@/lib/historico"
import type { Session } from "next-auth"
import { contratoEfetivo, quadroDoCard } from "@/lib/quadro-do-card"
import { selectContrato } from "@/lib/quadro-do-card-server"
import { podeAprovarEntrega } from "@/lib/quem-aprova"
import { ehGestor } from "@/lib/papel"
import { demandaNoEscopo } from "@/lib/escopo-demanda"
import { ehSolicitacaoDeCobertura } from "@/lib/job-fase"
import { avisarMaterialSalvoNoCard } from "@/lib/avisos-entrega-videomaker"
import { garantirEspelhoEAvisar } from "@/lib/espelho-do-videomaker"
import { executorDaPessoa } from "@/lib/executor-espelho"
import { novoTokenPublico } from "@/lib/acompanhamento-gravacao"

type Params = { params: Promise<{ id: string }> }

// Garante que a demanda pertence à org da sessão e está no escopo da pessoa
// (404 se não). Retorna a org ativa e o prazo já gravado — usado para não barrar
// a edição de uma demanda antiga cujo prazo continua o mesmo (a regra "prazo >=
// hoje" vale para o que muda agora).
async function assertDemandaOrg(
  session: Session | null,
  id: string
): Promise<{ organizacaoId: string; dataLimiteAtual: Date | null } | NextResponse> {
  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return semOrg()
  const dem = await prisma.demanda.findUnique({
    where: { id },
    select: { organizacaoId: true, dataLimite: true },
  })
  if (!pertenceAOrg(dem, organizacaoId)) return NextResponse.json({ error: "Não encontrado" }, { status: 404 })
  if (!session?.user?.id || !(await demandaNoEscopo(session.user.id, organizacaoId, ehGestor(session), id))) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 })
  }
  return { organizacaoId, dataLimiteAtual: dem?.dataLimite ?? null }
}

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const { id } = await params
  // LER aceita espelho; PUT e DELETE, logo abaixo, continuam em
  // `assertDemandaOrg` — editar briefing e excluir o card são da dona.
  const acesso = await requireDemandaAcesso(session, id, "acompanhar")
  if (acesso instanceof NextResponse) return acesso
  // A empresa pode ver o card; a pessoa, só se ele estiver no escopo dela.
  if (!(await demandaNoEscopo(session.user.id, acesso.organizacaoId, ehGestor(session), id))) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 })
  }

  const demanda = await prisma.demanda.findUnique({
    where: { id },
    // O link "foi postado" é de quem pediu (lib/cobranca-solicitante.ts), não da ficha.
    omit: { postagemToken: true },
    include: {
      solicitante: { select: { id: true, nome: true, email: true } },
      gestor: { select: { id: true, nome: true } },
      videomaker: { select: { id: true, nome: true, cidade: true, telefone: true, usuarioId: true, ...selectContrato(acesso.organizacaoId) } },
      editor: { select: { id: true, nome: true, especialidade: true, telefone: true, whatsapp: true, usuarioId: true } },
      designer: { select: { id: true, nome: true, email: true, usuarioId: true } },
      responsavel: { select: { id: true, nome: true, email: true, tipo: true } },
      responsaveis: { select: { usuario: { select: { id: true, nome: true, tipo: true } } } },
      linhaProjetoRef: { select: { id: true, nome: true } },
      arquivos: {
        orderBy: [{ sequencia: "asc" }, { createdAt: "asc" }],
        // thumbnailUrl: a miniatura do vídeo final no card (Giovani, 05/11/2026).
        select: { id: true, tipoArquivo: true, url: true, originalUrl: true, nomeArquivo: true, sequencia: true, createdAt: true, thumbnailUrl: true },
      },
      historicos: {
        include: { usuario: { select: { id: true, nome: true } } },
        orderBy: { createdAt: "desc" },
      },
      comentarios: {
        include: { usuario: { select: { id: true, nome: true } } },
        orderBy: { createdAt: "desc" },
      },
      // Só os alertas da empresa ATIVA: o card espelhado tem também os da
      // parceira (o sino de quem ela escolheu), que não são assunto da dona.
      alertas: {
        where: { status: "ativo", organizacaoId: acesso.organizacaoId },
        orderBy: { createdAt: "desc" },
      },
      produtos: {
        include: { produto: { select: { id: true, nome: true } } },
      },
      marca: { select: { id: true, nome: true, pastaDrive: true } },
      aprovacoesVideo: {
        where: { status: "pendente" },
        orderBy: { createdAt: "desc" },
        take: 1,
        // expiresAt vai junto: o link pode estar de pé na tela e morto para o
        // cliente. Em 17/08/2026, 44 das 49 aprovações pendentes estavam
        // expiradas — e a tela mostrava o link em verde, com check.
        select: { token: true, urlVideo: true, status: true, createdAt: true, expiresAt: true },
      },
      // Só os rótulos congelados. As relações `origem`/`destino` da aresta
      // atravessam a fronteira entre empresas, e este payload vai para os DOIS
      // lados — é exatamente o caminho que `nomeOrigem`/`nomeDestino` existem
      // para não precisar percorrer.
      compartilhamentos: { where: { revogadoEm: null }, select: SELECT_ESPELHO },
    },
  })

  if (!demanda) return NextResponse.json({ error: "Não encontrado" }, { status: 404 })

  const ehDona = acesso.papel === "dona"

  // A última versão enviada, respondida ou não: é ela que o detalhe mostra na
  // aba Aprovação (com o player) e é dela que sai o "Ajuste pedido por…".
  // Só para a dona: o token é o link do cliente final dela.
  const ultimaEntrega = !ehDona ? null : await prisma.aprovacaoVideo.findFirst({
    where: { demandaId: id, demanda: { organizacaoId: demanda.organizacaoId } },
    orderBy: { createdAt: "desc" },
    select: { token: true, status: true, comentario: true, aprovadoPor: true, updatedAt: true },
  })
  // Quem faz a peça vê, mas não aprova a própria entrega; a outra empresa de
  // um espelhamento também não (a resposta ao cliente final é da dona).
  const podeAprovar = acesso.papel === "dona" && podeAprovarEntrega(
    { usuarioId: session.user.id, gestor: ehGestor(session) },
    demanda,
  )

  // Em que quadro o card mora (lib/quadro-do-card.ts): o detalhe mostra a camada
  // de Job e o "Converter em Job" pela mesma regra dos quadros. O contrato sai
  // como resposta pronta; o vínculo comercial não vai no payload.
  const { tipoContrato, vinculos, ...videomaker } = demanda.videomaker ?? { tipoContrato: null, vinculos: [] }
  const contratoVideomaker = demanda.videomaker ? contratoEfetivo(vinculos[0]?.tipoContrato, tipoContrato) : null

  // A nota do videomaker na ficha da gravação: a mesma regra do quadro
  // (veNotaDoVideomaker). Os custos são de quem paga — a empresa ativa.
  // Nunca para a parceira: a nota e o pagamento do videomaker são da dona, e a
  // consulta das notas é por card, não por empresa.
  const pagamento = ehDona && demanda.videomakerId && await veNotaDoVideomaker(session.user.id, acesso.organizacaoId, ehGestor(session))
    ? {
        custos: await prisma.custoVideomaker.findMany({ where: { organizacaoId: acesso.organizacaoId, demandaId: id }, select: { statusPagamento: true, pago: true, notaFiscalUrl: true } }),
        // O token é o link que o videomaker usa para mandar a nota, e a url é
        // o arquivo que a Débora baixa: a ficha oferece os dois. Só aqui,
        // nunca na lista do quadro.
        notasFiscais: await prisma.notaFiscalUpload.findMany({ where: { demandaId: id, videomakerId: demanda.videomakerId }, select: { status: true, token: true, url: true } }),
      }
    : {}

  // O link de entrega do videomaker é o do convite dele nesta gravação (lib/
  // entrega-da-gravacao.ts): a ficha oferece para copiar e cobrar. Só para a dona.
  const conviteEntrega = demanda.videomakerId && ehDona
    ? await prisma.conviteVideomaker.findFirst({
        where: { demandaId: id, videomakerId: demanda.videomakerId, status: { in: ["aceito", "pendente"] } },
        orderBy: { createdAt: "desc" },
        select: { token: true },
      })
    : null

  const completo = { ...demanda, videomaker: demanda.videomaker ? videomaker : null, ...pagamento, conviteEntrega }
  // A pessoa é quem a parceira escolheu para fazer o card (o X da GH)? A tela
  // mostra a ela as ações de captação e entrega.
  const souExecutorDoEspelho = !ehDona && !!(await executorDaPessoa(session.user.id, acesso.organizacaoId, id))
  return NextResponse.json({
    // A parceira lê o card pela lista branca (lib/compartilhamento.ts), nunca inteiro.
    // Quem só faz a gravação pela parceira (não é gestão dela) não vê a conversa
    // entre as duas empresas.
    demanda: ehDona ? completo : projecaoDoEspelho(completo, acesso.nomeContraparte ?? "Empresa parceira", { paraExecutor: !ehGestor(session) }),
    quadro: quadroDoCard({ ...demanda, contratoVideomaker, espelhoAutomatico: acesso.papel === "espelho" && !!acesso.porVideomakerId }),
    contratoVideomaker,
    // O que a tela precisa para desenhar a faixa e esconder os blocos que a
    // outra empresa não opera. `papel` vem do acesso, não do payload, porque é
    // ele que a rota já usou para autorizar.
    espelho: espelhoDoCard(demanda.compartilhamentos, acesso.organizacaoId),
    papelNoCard: acesso.papel,
    souExecutorDoEspelho,
    ultimaEntrega,
    podeAprovarEntrega: podeAprovar,
  })
}

const STATUS_VISIVEL_TO_INTERNO: Record<string, string> = {
  entrada: "aguardando_triagem",
  producao: "planejamento",
  edicao: "fila_edicao",
  aprovacao: "revisao_pendente",
  para_postar: "aprovado",
  finalizado: "encerrado",
}

function normalizarTextoObrigatorio(
  body: Record<string, unknown>,
  campo: "titulo" | "descricao",
  label: string,
  min: number
): NextResponse | null {
  if (!Object.prototype.hasOwnProperty.call(body, campo)) return null

  const valor = body[campo]
  if (typeof valor !== "string") {
    return erroDeCampo(campo, `${label} inválido.`)
  }

  const texto = valor.trim()
  if (texto.length < min) {
    return erroDeCampo(campo, `${label} deve ter pelo menos ${min} caracteres.`)
  }

  body[campo] = texto
  return null
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const { id } = await params
  const guard = await assertDemandaOrg(session, id)
  if (guard instanceof NextResponse) return guard
  const body = await req.json()
  // Os links do material (12/11/2026): até aqui, quem tinha o card no escopo
  // trocava o vídeo final e os brutos sem "Editar Demanda" — o solicitante no
  // próprio pedido, o videomaker o vídeo final de uma edição que é da equipe.
  // A régua é a das rotas de arquivo; o videomaker segue salvando o material
  // dele na ficha (#136), como no link do convite (podeTrocarLinksDoMaterial).
  if (body.linkBrutos !== undefined || body.linkFinal !== undefined) {
    const campos = { linkBrutos: body.linkBrutos !== undefined, linkFinal: body.linkFinal !== undefined }
    const negado = await guardaDoCard(session, guard.organizacaoId, id,
      (u, d) => podeTrocarLinksDoMaterial(u, d, campos), SEM_PERMISSAO_DE_ENVIO)
    if (negado) return negado
  }
  if (body.videomakerId !== undefined) {
    const acesso = await requireAcesso("editarDemanda")
    if (acesso instanceof NextResponse) return acesso
    if (!["admin", "gestor"].includes(acesso.papel)) return NextResponse.json({error:"Apenas a gestão pode atribuir profissionais"},{status:403})
  }

  // A edição inline é a porta por onde as datas absurdas entraram (há prazos
  // gravados no ano 0026 e no ano 0001). O prazo só é checado quando MUDA: senão
  // salvar o título de uma demanda antiga esbarraria no prazo vencido dela.
  if (body.dataLimite !== undefined && !mesmoDia(body.dataLimite, guard.dataLimiteAtual)) {
    const prazo = validarPrazo(body.dataLimite)
    if (!prazo.ok) return erroDeCampo("dataLimite", prazo.motivo)
  }

  const erroTitulo = normalizarTextoObrigatorio(body, "titulo", "Título", 3)
  if (erroTitulo) return erroTitulo
  const erroDescricao = normalizarTextoObrigatorio(body, "descricao", "Descrição", 10)
  if (erroDescricao) return erroDescricao

  // Sem a rede (módulo "rede"), só se escala gente da empresa, em qualquer
  // slot e com QUALQUER prefixo ("x:<id>" e "user:" também chegam a um
  // videomaker no resolvedor). Confere ANTES de resolver: resolver cria o
  // vínculo, e aí qualquer um viraria "da empresa". Quem já está no card fica.
  const vmEscolhido = typeof body.videomakerId === "string" ? body.videomakerId : ""
  const edEscolhido = typeof body.editorId === "string" ? body.editorId : ""
  let vmNoCard: string | null = null
  if (vmEscolhido || edEscolhido) {
    const noCard = await prisma.demanda.findUnique({ where: { id }, select: { videomakerId: true, editorId: true } })
    vmNoCard = noCard?.videomakerId ?? null
    if (!(await pessoaDoSlotLiberada(guard.organizacaoId, vmEscolhido, "captacao", noCard?.videomakerId))) {
      return erroDeCampo("videomakerId", FORA_DA_REDE)
    }
    if (!(await pessoaDoSlotLiberada(guard.organizacaoId, edEscolhido, "edicao", noCard?.editorId))) {
      return erroDeCampo("editorId", FORA_DA_REDE)
    }
  }

  // Resolver tokens de atribuição unificada (vm:/ed:/user:) → id real do slot.
  // Cria registro espelho automaticamente quando a pessoa vem de outra tabela.
  try {
    if (typeof body.videomakerId === "string" && body.videomakerId.includes(":")) {
      // Quem já está no card fica, mesmo sem estar na lista (card de antes da
      // Onda 2B): salvar o card de novo não pode derrubá-lo.
      body.videomakerId = vmNoCard && body.videomakerId === `vm:${vmNoCard}`
        ? vmNoCard
        : await resolveParaVideomaker(body.videomakerId, guard.organizacaoId)
    }
    if (typeof body.editorId === "string" && body.editorId.includes(":")) {
      body.editorId = await resolveParaEditor(body.editorId, guard.organizacaoId)
    }
  } catch (e) {
    console.error("[Demanda PUT] Erro ao resolver atribuição:", e)
    const msg = e instanceof Error && e.message.includes("lista da sua empresa") ? e.message : "Erro ao resolver a pessoa atribuída"
    return NextResponse.json({ error: msg }, { status: 400 })
  }

  if (body.statusVisivel) {
    const novoStatusInterno = STATUS_VISIVEL_TO_INTERNO[body.statusVisivel]
    const demandaAtual = await prisma.demanda.findUnique({
      where: { id },
      select: { statusInterno: true, statusVisivel: true, finalizadaEm: true, updatedAt: true, videomakerId: true, codigo: true, titulo: true },
    })

    if (!demandaAtual || !novoStatusInterno) return NextResponse.json({ error: "Demanda ou status inválido" }, { status: 400 })
    const [demanda] = await prisma.$transaction([
      prisma.demanda.update({
        where: { id, updatedAt: demandaAtual.updatedAt },
        data: {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          statusVisivel: body.statusVisivel as any,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          statusInterno: novoStatusInterno as any,
          // Marcar data de finalização automaticamente
          ...marcadorConclusao(demandaAtual, body.statusVisivel),
        },
      }),
      prisma.historicoStatus.create({
        data: {
          demandaId: id,
          statusAnterior: demandaAtual?.statusInterno ?? null,
          statusNovo: novoStatusInterno,
          origem: "manual",
          usuarioId: session.user.id,
          observacao: `Movido via Kanban para coluna "${body.statusVisivel}"`,
        },
      }),
    ])

    // Quando finalizar → auto-criar custo se videomaker externo (a regra está em registrarServicoPendente)
    if (body.statusVisivel === "finalizado" && demandaAtual?.videomakerId) {
      try {
        await registrarServicoPendente(prisma, guard.organizacaoId, id, demandaAtual.videomakerId)
      } catch (e) {
        console.error("Erro ao auto-criar custo:", e)
      }
    }

    // Quando finalizar → atualizar ultimoConteudo nos produtos vinculados a esta demanda
    if (body.statusVisivel === "finalizado") {
      try {
        const agora = new Date()
        const produtosVinculados = await prisma.demandaProduto.findMany({
          where: { demandaId: id },
          select: { produtoId: true },
        })
        if (produtosVinculados.length > 0) {
          await prisma.produto.updateMany({
            where: { id: { in: produtosVinculados.map((p) => p.produtoId) } },
            data: { ultimoConteudo: agora },
          })
        }
      } catch (e) {
        console.error("Erro ao atualizar ultimoConteudo dos produtos:", e)
      }
    }

    // Quando mover para edição (brutos enviados) → criar link de NF e notificar videomaker
    if (body.statusVisivel === "edicao" && demandaAtual?.videomakerId && await videomakerPedeNota(prisma, guard.organizacaoId, demandaAtual.videomakerId)) {
      try {
        const nf = await prisma.notaFiscalUpload.create({
          data: {
            token: novoTokenPublico(),
            demandaId: id,
            videomakerId: demandaAtual.videomakerId,
          },
        })

        // Enviar link de NF via WhatsApp
        const vm = await prisma.videomaker.findUnique({
          where: { id: demandaAtual.videomakerId },
          select: { nome: true, telefone: true },
        })
        if (vm?.telefone) {
          const configWpp = await getWhatsappConfig(guard.organizacaoId)
          if (configWpp) {
            const baseUrl = process.env.NEXTAUTH_URL || "https://nuflow.space"
            const link = `${baseUrl}/nf-upload/${nf.token}`
            const phone = vm.telefone.replace(/\D/g, "")
            await fetch(`${configWpp.instanceUrl}/message/sendText/${configWpp.instanceId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: configWpp.apiKey },
              body: JSON.stringify({
                number: phone,
                text: `Ola ${vm.nome}! Os brutos da demanda *${demandaAtual.codigo} - ${demandaAtual.titulo}* foram recebidos.\n\nPor favor, envie sua nota fiscal pelo link abaixo:\n${link}`,
              }),
            })
          }
        }
      } catch (e) {
        console.error("Erro ao criar NF upload:", e)
      }
    }

    // Quando mover para "Para Postar" → aprovar automaticamente todas as AprovacaoVideo pendentes.
    // O vídeo fica no armazenamento do NuFlow; o download sai da galeria e da Biblioteca.
    if (body.statusVisivel === "para_postar") {
      try {
        const aprovacoesPendentes = await prisma.aprovacaoVideo.findMany({
          where: { demandaId: id, status: "pendente" },
          select: { id: true, urlVideo: true, demandaId: true },
        })

        if (aprovacoesPendentes.length > 0) {
          // Marcar todas como aprovadas
          await prisma.aprovacaoVideo.updateMany({
            where: { demandaId: id, status: "pendente" },
            data: { status: "aprovado", aprovadoPor: "Sistema (Para Postar)" },
          })

          // Criar alerta para a equipe
          await prisma.alertaIA.create({
            data: {
              organizacaoId: guard.organizacaoId,
              demandaId: id,
              tipoAlerta: "video_aprovado",
              mensagem: `✅ ${aprovacoesPendentes.length} vídeo(s) aprovado(s) automaticamente ao mover para Para Postar!`,
              severidade: "info",
            },
          }).catch(() => null)
        }
      } catch (e) {
        console.error("Erro ao auto-aprovar aprovações ao mover para Para Postar:", e)
      }
    }

    return NextResponse.json(demanda)
  }

  // Detectar mudança de videomakerId / editorId para notificação WhatsApp
  let videomakeridAnterior: string | null | undefined
  let autoStatusVideomakerNotificado = false
  // Buscar estado anterior quando qualquer dos dois campos pode mudar
  let demandaAntes: {
    videomakerId: string | null; editorId: string | null; codigo: string; titulo: string;
    descricao: string | null; dataCaptacao: Date | null; tipoVideo: string | null;
    localGravacao: string | null; cidade: string | null; statusInterno: string;
    telefoneSolicitante: string | null;
    solicitante: { telefone: string | null } | null;
  } | null = null

  if (body.videomakerId !== undefined || body.editorId !== undefined) {
    demandaAntes = await prisma.demanda.findUnique({
      where: { id },
      select: {
        videomakerId: true, editorId: true, codigo: true, titulo: true, descricao: true,
        dataCaptacao: true, tipoVideo: true, localGravacao: true, cidade: true,
        statusInterno: true, telefoneSolicitante: true,
        solicitante: { select: { telefone: true } },
      },
    })
  }

  if (body.videomakerId !== undefined) {
    videomakeridAnterior = demandaAntes?.videomakerId
    autoStatusVideomakerNotificado = Boolean(body.videomakerId && body.videomakerId !== videomakeridAnterior)
  }

  // Detectar mudança de editorId para notificação WhatsApp
  if (body.editorId !== undefined && demandaAntes) {
    const editorAnterior = demandaAntes.editorId
    if (body.editorId && body.editorId !== editorAnterior) {
      const novoEditor = await prisma.editor.findUnique({
        where: { id: body.editorId },
        select: { nome: true, telefone: true, whatsapp: true },
      })
      if (novoEditor && demandaAntes) {
        const telEditor = novoEditor.whatsapp || novoEditor.telefone
        // Notificar editor
        if (telEditor) {
          emSegundoPlano(() => sendWhatsappMessage(
            telEditor,
            templates.editorSelecionado(demandaAntes.codigo, demandaAntes.titulo),
            id
          ), "wa-editor-atribuido")
        }
        // Notificar solicitante que editor foi atribuído
        const telSolicitante = demandaAntes.telefoneSolicitante || demandaAntes.solicitante?.telefone
        if (telSolicitante) {
          const telEditorFmt = telEditor
            ? telEditor.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3")
            : undefined
          emSegundoPlano(() => sendWhatsappMessage(
            telSolicitante,
            templates.profissionalSelecionadoSolicitante(novoEditor.nome, demandaAntes.codigo, demandaAntes.titulo, telEditorFmt),
            id, undefined, { aviso: "andamento" }
          ), "wa-solicitante-profissional")
        }
      }
    }
  }

  // Responsáveis: aceita `responsavelId` (singular, edição inline) ou
  // `responsavelIds[]` (multi, Growth). A gravação acontece depois do update,
  // via setResponsaveis — que mantém a M2M e a coluna derivada em sincronia.
  let responsaveisPut = lerResponsaveisDoBody(body)
  if (responsaveisPut !== undefined) {
    const validados = await validarResponsaveis(responsaveisPut, guard.organizacaoId)
    if (validados instanceof NextResponse) return validados
    responsaveisPut = validados
  }
  if (body.editorId) {
    const editor = await prisma.editor.findFirst({
      where: { id: body.editorId, vinculos: { some: { organizacaoId: guard.organizacaoId } } },
      select: { id: true },
    })
    if (!editor) return NextResponse.json({ error: "Editor inválido para esta organização" }, { status: 400 })
  }
  if (body.videomakerId) {
    const videomaker = await prisma.videomaker.findUnique({
      where: { id: body.videomakerId },
      select: { id: true },
    })
    if (!videomaker) return NextResponse.json({ error: "Videomaker inválido" }, { status: 400 })
  }
  if (body.linhaProjetoId) {
    const linha = await prisma.linhaProjeto.findFirst({
      where: { id: body.linhaProjetoId, organizacaoId: guard.organizacaoId },
      select: { id: true },
    })
    if (!linha) return NextResponse.json({ error: "Linha/projeto inválida para esta organização" }, { status: 404 })
  }

  // Equipamento | Institucional. Vêm juntos da ficha: institucional exige a
  // marca desta empresa; voltar a equipamento limpa a marca.
  let focoMarca: { foco: "equipamento" | "institucional"; marcaId: string | null } | undefined
  if (body.foco !== undefined) {
    if (body.foco !== "equipamento" && body.foco !== "institucional") {
      return erroDeCampo("foco", "Escolha equipamento ou institucional.")
    }
    const marca = await marcaDoPedido(body.foco, typeof body.marcaId === "string" ? body.marcaId : undefined, guard.organizacaoId)
    if (marca instanceof NextResponse) return marca
    focoMarca = { foco: body.foco, marcaId: marca }
  }

  // Gravação externa: quem edita e o tipo. Nulo limpa; fora da lista é erro, não silêncio.
  if (body.edicaoPor !== undefined && body.edicaoPor !== null && !ehEdicaoDaGravacao(body.edicaoPor)) {
    return NextResponse.json({ error: "Quem edita: videomaker, equipe ou sem edição." }, { status: 400 })
  }
  if (body.tipoGravacao !== undefined && body.tipoGravacao !== null && !ehTipoDeGravacao(body.tipoGravacao)) {
    return NextResponse.json({ error: "Tipo: entrega de equipamento, demonstração, conteúdo ou evento." }, { status: 400 })
  }
  const textoCurto = (v: unknown, max: number) => v === undefined ? undefined : typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null

  const updateData: Record<string, any> = {
    titulo: body.titulo,
    descricao: body.descricao,
    cidade: body.cidade,
    prioridade: body.prioridade,
    dataLimite: body.dataLimite !== undefined
      ? (body.dataLimite ? new Date(body.dataLimite) : null)
      : undefined,
    // responsavelId NÃO entra aqui: quem grava é setResponsaveis (abaixo),
    // junto com a M2M, para as duas fontes nunca divergirem.
    ...(body.linhaProjetoId !== undefined ? { linhaProjetoId: body.linhaProjetoId || null } : {}),
    dataCaptacao: body.dataCaptacao !== undefined
      ? (body.dataCaptacao ? new Date(body.dataCaptacao) : null)
      : undefined,
    videomakerId: body.videomakerId,
    editorId: body.editorId,
    socialId: body.socialId,
    gestorId: body.gestorId,
    linkBrutos: body.linkBrutos,
    linkFinal: body.linkFinal,
    linkPostagem: body.linkPostagem,
    linkCliente: body.linkCliente,
    localGravacao: body.localGravacao,
    edicaoPor: body.edicaoPor,
    tipoGravacao: body.tipoGravacao,
    temBrinde: typeof body.temBrinde === "boolean" || body.temBrinde === null ? body.temBrinde : undefined,
    brinde: textoCurto(body.brinde, 120),
    levar: textoCurto(body.levar, 300),
    clienteFinalNome: textoCurto(body.clienteFinalNome, 160),
    clienteFinalTelefone: textoCurto(body.clienteFinalTelefone, 30),
    motivoImpedimento: body.motivoImpedimento,
    classificacao: body.classificacao,
    formato: body.formato,
    linkFolderBrutos: body.linkFolderBrutos,
    linkFolderFinal: body.linkFolderFinal,
    ...(focoMarca ?? {}),
  }

  // Cobertura com novo videomaker → mudar status para aguardando confirmação
  if (autoStatusVideomakerNotificado) {
    updateData.statusInterno = "videomaker_notificado"
    updateData.statusVisivel = STATUS_PARA_COLUNA.videomaker_notificado
  }

  // Estado anterior, lido antes de gravar: é o que permite dizer O QUE mudou, e
  // não só que "alguém mexeu". Editar e trocar responsável não deixavam rastro
  // nenhum — só mudança de status entrava no histórico.
  const antesDaEdicao = await prisma.demanda.findUnique({
    where: { id },
    include: { responsaveis: { select: { usuario: { select: { id: true, nome: true } } } } },
  })

  let demanda
  try {
    demanda = await prisma.$transaction(async tx => {
      // Atribuição, invalidação dos links antigos e novo aviso durável são um commit.
      if (body.videomakerId !== undefined) {
        await tx.$queryRaw`SELECT id FROM demandas WHERE id=${id} AND "organizacaoId"=${guard.organizacaoId} FOR UPDATE`
        const atual = await tx.demanda.findUniqueOrThrow({where:{id,organizacaoId:guard.organizacaoId}})
        if(atual.updatedAt.getTime()!==antesDaEdicao?.updatedAt.getTime()) throw new ConviteInvalido("O job mudou. Atualize a página antes de atribuir.")
        // Trocou: os convites de antes viram "substituido" e quem saiu é avisado (lib/convites.ts).
        if(atual.videomakerId!==body.videomakerId) await substituirConvites(tx,guard.organizacaoId,id,(body.videomakerId as string|null)||null)
      }
      const d = await tx.demanda.update({ where: { id }, data: updateData })
      if(autoStatusVideomakerNotificado) await emitirConvite(tx,{organizacaoId:guard.organizacaoId,usuarioId:session.user.id},id,body.videomakerId)
      return d
    })
  } catch(e) {
    if(e instanceof ConviteInvalido) return NextResponse.json({error:e.message},{status:e.status})
    throw e
  }

  // Videomaker que trabalha por uma empresa: o card vai para lá sozinho
  // (lib/espelho-do-videomaker.ts). Sair do card é o gatilho do banco que tira.
  if (body.videomakerId !== undefined && demanda.videomakerId) await garantirEspelhoEAvisar(id)

  // O próprio videomaker da gravação salvou os brutos ou o vídeo pronto na
  // ficha, sem mudar a etapa: a operação é avisada como em qualquer entrega
  // (lib/avisos-entrega-videomaker.ts). Link novo, não o mesmo regravado; se
  // foi a equipe que editou, ela já sabe — nada sai.
  if (antesDaEdicao?.videomakerId && (ehSolicitacaoDeCobertura(antesDaEdicao) || !!antesDaEdicao.tipoGravacao)) {
    const novo = (campo: "linkBrutos" | "linkFinal") => body[campo] !== undefined && !!demanda[campo]?.trim() && demanda[campo]?.trim() !== antesDaEdicao[campo]?.trim()
    const partes = [novo("linkBrutos") && "brutos" as const, novo("linkFinal") && "video" as const].filter((x): x is "brutos" | "video" => !!x)
    // Revisão do #136: quando o link completa o material, a ficha anda a etapa
    // logo depois (ArquivosDaGravacao → avancarGravacao → PATCH /status), e a
    // mudança de etapa já avisa (mudar-status.ts: WhatsApp, e-mail e sino, com
    // os links). Avisar aqui também daria dois avisos do mesmo envio. Só
    // quando o videomaker PODE dar esse passo (job-transicoes: brutos_enviados
    // sim, "aprovado" não): se a etapa vai ser recusada, este é o único aviso.
    const alvo = statusAoGravarMaterial(antesDaEdicao, { linkBrutos: demanda.linkBrutos, linkFinal: demanda.linkFinal })
    const etapaVaiAvisar = !!alvo && ACOES_DO_VIDEOMAKER.includes(alvo)
    if (partes.length && !etapaVaiAvisar) {
      const vm = await prisma.videomaker.findUnique({ where: { id: antesDaEdicao.videomakerId }, select: { usuarioId: true } })
      if (vm?.usuarioId && vm.usuarioId === session.user.id) {
        emSegundoPlano(() => avisarMaterialSalvoNoCard(guard.organizacaoId, id, partes, session.user.id), "aviso-entrega-videomaker")
      }
    }
  }

  // Responsáveis: vale tanto para `responsavelId` (singular) quanto para
  // `responsavelIds[]` — antes só o array reconstruía a M2M, e a edição inline
  // deixava o filtro por responsável apontando para o responsável antigo.
  if (responsaveisPut !== undefined) {
    await setResponsaveis(id, responsaveisPut)
  }

  // Rastro da edição. Vai em segundo plano: é registro, não pode atrasar nem
  // derrubar a resposta de quem acabou de salvar.
  emSegundoPlano(async () => {
    const statusAtual = demanda.statusInterno
    await registrarEdicao(id, session.user.id, antesDaEdicao, updateData, statusAtual)

    if (responsaveisPut !== undefined) {
      // Avisa QUEM ENTROU — só os novos, e nunca quem se atribuiu sozinho.
      // Videomaker e editor sempre receberam WhatsApp ao serem escalados; o
      // responsável do Growth não recebia nada e só descobria o trabalho
      // abrindo o sistema.
      const jaEram = new Set((antesDaEdicao?.responsaveis ?? []).map((r) => r.usuario?.id).filter(Boolean))
      const novos = (responsaveisPut ?? []).filter((uid) => !jaEram.has(uid) && uid !== session.user.id)
      if (novos.length > 0) {
        const pessoas = await prisma.usuario.findMany({
          where: { id: { in: novos }, status: "ativo", telefone: { not: null } },
          select: { telefone: true },
        })
        const prazo = demanda.dataLimite ? formatarDataCurta(demanda.dataLimite) : null
        const msg = templates.responsavelAtribuido(demanda.codigo, demanda.titulo, prazo)
        await Promise.allSettled(
          pessoas.map((p) => sendWhatsappMessage(p.telefone!, msg, id, guard.organizacaoId))
        )
      }

      const depois = await prisma.demandaResponsavel.findMany({
        where: { demandaId: id },
        select: { usuario: { select: { nome: true } } },
      })
      await registrarTrocaResponsavel(
        id,
        session.user.id,
        (antesDaEdicao?.responsaveis ?? []).map((r) => r.usuario?.nome).filter(Boolean) as string[],
        depois.map((r) => r.usuario?.nome).filter(Boolean) as string[],
        statusAtual
      )
    }

    // Quem passou a executar. Era o buraco do histórico: atribuir videomaker ou
    // editor não deixava rastro nenhum — e "quem pegou a demanda pra executar" é
    // exatamente o que a equipe pediu para conseguir ver.
    if (body.videomakerId !== undefined && demandaAntes) {
      await registrarTrocaExecutor(
        id, session.user.id, "videomaker",
        demandaAntes.videomakerId, (body.videomakerId as string | null) || null,
        statusAtual, guard.organizacaoId
      )
    }
    if (body.editorId !== undefined && demandaAntes) {
      await registrarTrocaExecutor(
        id, session.user.id, "editor",
        demandaAntes.editorId, (body.editorId as string | null) || null,
        statusAtual, guard.organizacaoId
      )
    }
  }, "historico-edicao")

  // Registrar histórico se mudou para videomaker_notificado
  if (autoStatusVideomakerNotificado) {
    await prisma.historicoStatus.create({
      data: {
        demandaId: id,
        statusNovo: "videomaker_notificado",
        usuarioId: session.user.id,
        origem: "manual",
        observacao: "Videomaker notificado via WhatsApp — aguardando confirmação de cobertura",
      },
    }).catch(() => null)
  }

  return NextResponse.json(demanda)
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const { id } = await params
  const guard = await assertDemandaOrg(session, id)
  if (guard instanceof NextResponse) return guard
  // Excluir é da gestão ou de quem tem `excluirDemanda` — a mesma regra que a
  // ficha usa para mostrar o botão. Antes bastava ser da empresa: o ícone de
  // lixeira do quadro apagava o card de qualquer um.
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  if (!["admin", "gestor"].includes(acesso.papel) && !acesso.permissoes.excluirDemanda) {
    return NextResponse.json({ error: "Sem permissão para excluir demandas" }, { status: 403 })
  }

  await prisma.demanda.delete({ where: { id } })

  return NextResponse.json({ ok: true })
}
