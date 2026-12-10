// As etapas do quadro de Gravações Externas.
//
// Pedido de 28/10/2026: o quadro (antes "Jobs") usava as seis colunas do
// audiovisual — Entrada, Produção, Edição… — e tudo o que acontece antes da
// edição caía em "Produção": achar o videomaker, agendar, gravar, esperar o
// drive. A planilha CONTROLE VIDEOMAKER existia porque o quadro não dizia em
// que pé cada gravação estava (61 linhas "Agendado" com data passada, nunca
// atualizadas). As colunas agora são as etapas da gravação, na ordem em que a
// Débora acompanha.
//
// Cinco, não seis (pedido do Giovani no mesmo dia): "Gravado, falta o
// material" saiu de coluna. Do agendado o card vai direto para a edição ou,
// se veio editado, para o envio. O que a coluna mostrava virou etiqueta: a
// gravação agendada cuja data passou sem material chegar (`faltaOMaterial`).
//
// Nada novo no banco: a etapa é DERIVADA do `statusInterno`, como a fase em
// job-fase.ts. A nota e o pagamento do videomaker não são etapa — correm em
// paralelo desde que o material chega (decisão do Giovani: "mandou o arquivo,
// editado ou bruto, já tem que enviar a nota") e aparecem no card.
//
// Sem import de runtime do Prisma: este módulo vai para o navegador.
import type { StatusInterno } from "@prisma/client"
import { momentoDoJob } from "./ficha-do-job"
import { proximaAcao, responsavelAtual, type JobParaLeitura, type Responsavel } from "./job-fase"

export type EtapaDaGravacao = "a_agendar" | "agendado" | "em_edicao" | "para_enviar" | "concluido"

export const ETAPAS: { id: EtapaDaGravacao; rotulo: string; dica: string }[] = [
  { id: "a_agendar",   rotulo: "A agendar",              dica: "Achar o videomaker e confirmar dia e hora." },
  { id: "agendado",    rotulo: "Agendado",               dica: "Videomaker confirmado, até o material chegar." },
  { id: "em_edicao",   rotulo: "Em edição",              dica: "Só o que não veio editado pelo videomaker." },
  { id: "para_enviar", rotulo: "Para enviar ao cliente", dica: "Pronto: editado aqui ou pelo videomaker." },
  { id: "concluido",   rotulo: "Concluído",              dica: "Enviado ao cliente. A gravação cancelada também fica aqui." },
]

export const ROTULO_DA_ETAPA = Object.fromEntries(ETAPAS.map((e) => [e.id, e.rotulo])) as Record<EtapaDaGravacao, string>

/**
 * StatusInterno → etapa. `Record` completo: status novo no enum sem etapa não
 * compila — e o teste enumera o enum em runtime.
 */
export const ETAPA_DO_STATUS: Record<StatusInterno, EtapaDaGravacao> = {
  // Ninguém confirmou ainda. O convite enviado e sem resposta continua aqui:
  // a gravação só está agendada quando o videomaker aceita.
  pedido_criado:                "a_agendar",
  aguardando_aprovacao_interna: "a_agendar",
  aguardando_triagem:           "a_agendar",
  urgencia_pendente_aprovacao:  "a_agendar",
  urgencia_aprovada:            "a_agendar",
  planejamento:                 "a_agendar",
  videomaker_recusou:           "a_agendar",
  videomaker_notificado:        "a_agendar",

  // Gravou e ainda não mandou: continua agendado, com a etiqueta
  // "Falta o material" (faltaOMaterial).
  videomaker_aceitou:           "agendado",
  captacao_agendada:            "agendado",
  captacao_realizada:           "agendado",

  // Material recebido e nosso para editar. A revisão e o ajuste ainda são
  // edição: o vídeo não está pronto para o cliente.
  brutos_enviados:              "em_edicao",
  editor_atribuido:             "em_edicao",
  fila_edicao:                  "em_edicao",
  editando:                     "em_edicao",
  revisao_pendente:             "em_edicao",
  ajuste_solicitado:            "em_edicao",
  impedimento:                  "em_edicao",

  edicao_finalizada:            "para_enviar",
  aprovado:                     "para_enviar",
  postagem_pendente:            "para_enviar",

  postado:                      "concluido",
  entregue_cliente:             "concluido",
  contagem_15_dias_iniciada:    "concluido",
  lembrete_15_dias_enviado:     "concluido",
  expirado:                     "concluido",
  encerrado:                    "concluido",
}

export function etapaDaGravacao(job: { statusInterno: string }): EtapaDaGravacao {
  return ETAPA_DO_STATUS[job.statusInterno as StatusInterno] ?? "a_agendar"
}

const ordem = (e: EtapaDaGravacao) => ETAPAS.findIndex((x) => x.id === e)

/**
 * O status que soltar o card na etapa aplica.
 *
 * Só "Em edição" depende de onde o card vem: chegando do agendado, é o
 * material que chegou (`brutos_enviados`, que pede o link do drive e a nota do
 * videomaker); voltando de "Para enviar", é edição de novo (`editando`).
 * "Para enviar" vale para os dois caminhos — editado aqui ou pelo videomaker.
 */
export function statusAoSoltar(destino: EtapaDaGravacao, origem: EtapaDaGravacao): StatusInterno {
  switch (destino) {
    case "a_agendar":   return "planejamento"
    case "agendado":    return "captacao_agendada"
    case "em_edicao":   return ordem(origem) < ordem("em_edicao") ? "brutos_enviados" : "editando"
    case "para_enviar": return "aprovado"
    case "concluido":   return "entregue_cliente"
  }
}

/** Etapas em que o card só entra com o videomaker escalado. */
export const PEDE_VIDEOMAKER: EtapaDaGravacao[] = ["agendado"]

/**
 * Agendado, mas o dia já passou (ou o videomaker marcou que gravou) e o
 * material não chegou. É o que a coluna "Gravado" mostrava — e o que a
 * planilha escondia: a linha ficava "Agendado" para sempre.
 */
export function faltaOMaterial(
  job: { statusInterno: string; dataCaptacao?: string | Date | null; dataEvento?: string | Date | null },
  hoje: string,
): boolean {
  if (etapaDaGravacao(job) !== "agendado") return false
  if (job.statusInterno === "captacao_realizada") return true
  const dia = momentoDoJob(job)?.dia
  return !!dia && dia < hoje
}

/**
 * O material do videomaker chegou nesta mudança? É quando a nota dele é pedida.
 *
 * Antes só `brutos_enviados` pedia. O material editado pelo videomaker vai
 * direto do agendado para "Para enviar", sem passar por brutos — e a nota tem
 * que ser pedida do mesmo jeito. Encerrar sem entrega não conta.
 */
export function materialChegouAgora(de: string, para: string): boolean {
  if (para === "encerrado" || para === "expirado") return false
  const antes = ordem(etapaDaGravacao({ statusInterno: de }))
  const depois = ordem(etapaDaGravacao({ statusInterno: para }))
  return antes <= ordem("agendado") && depois >= ordem("em_edicao")
}

// ── Quem edita ───────────────────────────────────────────────────────────────
//
// Combinado no agendamento (decisão do Giovani, 28/10/2026): o brief já sai
// dizendo ao videomaker se ele edita, e a etiqueta no card diz para onde o
// material vai quando chegar — "Em edição" só recebe o que é nosso.

export type EdicaoDaGravacao = "videomaker" | "equipe" | "sem_edicao"

export const EDICAO: { id: EdicaoDaGravacao; rotulo: string; brief: string }[] = [
  { id: "equipe",     rotulo: "Nós editamos",     brief: "Mande só os brutos: a edição é nossa." },
  { id: "videomaker", rotulo: "Videomaker edita", brief: "Você entrega o vídeo editado, no modelo combinado." },
  { id: "sem_edicao", rotulo: "Sem edição",       brief: "O cliente recebe os brutos, sem edição." },
]

export function ehEdicaoDaGravacao(v: unknown): v is EdicaoDaGravacao {
  return EDICAO.some((e) => e.id === v)
}

export function rotuloDaEdicao(v: string | null | undefined): string | null {
  return EDICAO.find((e) => e.id === v)?.rotulo ?? null
}

// ── Nota e pagamento do videomaker ───────────────────────────────────────────
//
// Corre em paralelo às etapas: a nota é pedida quando o material chega
// (materialChegouAgora) e o card mostra em que pé ela está até o pagamento.
// Vem de CustoVideomaker.statusPagamento e NotaFiscalUpload.status, que a API
// só devolve para quem vê custos ou aprova pagamentos — sem eles, null.

export type PagamentoDoCard = {
  statusInterno: string
  videomakerId?: string | null
  custos?: { statusPagamento: string; pago: boolean }[] | null
  notasFiscais?: { status: string }[] | null
}

export type EtapaDaNota = "falta" | "contestada" | "recebida" | "compras" | "paga"
export type SituacaoDaNota = { etapa: EtapaDaNota; texto: string; tom: "falta" | "andamento" | "ok" | "alerta" }

/**
 * Em que pé está a nota. O caminho é o da casa: o videomaker manda a nota, a
 * Débora cadastra para pagamento, e ela é paga. `aguardando_pagamento` é
 * "cadastrada para pagamento" (Giovani, 12/11/2026: substituiu o "enviada
 * para compras" de 29/10). A etapa continua com o id "compras" por dentro.
 */
export function situacaoDaNota(job: PagamentoDoCard): SituacaoDaNota | null {
  if (!job.custos || !job.notasFiscais || !job.videomakerId) return null
  const custos = job.custos, notas = job.notasFiscais
  if (custos.some((c) => c.pago || c.statusPagamento === "pago")) return { etapa: "paga", texto: "Nota paga", tom: "ok" }
  if (custos.some((c) => c.statusPagamento === "aguardando_pagamento")) return { etapa: "compras", texto: "Cadastrada para pagamento", tom: "andamento" }
  if (custos.some((c) => c.statusPagamento === "contestado")) return { etapa: "contestada", texto: "Nota a refazer", tom: "alerta" }
  if (custos.some((c) => c.statusPagamento === "nf_enviada") || notas.some((n) => n.status === "enviada" || n.status === "aprovada")) {
    return { etapa: "recebida", texto: "Nota recebida", tom: "andamento" }
  }
  // Antes do material, a nota ainda não foi pedida — não é falta.
  if (ordem(etapaDaGravacao(job)) <= ordem("agendado")) return null
  if (job.statusInterno === "encerrado" && custos.length === 0 && notas.length === 0) return null
  return { etapa: "falta", texto: "Falta a nota", tom: "falta" }
}

// ── Próximo passo (card aberto) ──────────────────────────────────────────────
//
// Pedido do Giovani (28/10/2026): o card aberto mostra só o passo da vez, e o
// campo aparece quando chega a hora — contratou o videomaker, aparece o lugar
// do link do material; chegou o material, aparece a nota. Nada de todos os
// campos de uma vez. A nota corre ao lado (situacaoDaNota), não é passo.

export type PassoDaGravacao = "escalar" | "confirmar" | "material" | "edicao" | "enviar" | "concluido"

export function passoDaGravacao(job: { statusInterno: string; videomakerId?: string | null }): PassoDaGravacao {
  switch (etapaDaGravacao(job)) {
    case "a_agendar":   return job.videomakerId ? "confirmar" : "escalar"
    case "agendado":    return "material"
    case "em_edicao":   return "edicao"
    case "para_enviar": return "enviar"
    case "concluido":   return "concluido"
  }
}

/**
 * A frase de "próxima ação" do card no quadro de Gravações Externas. A de
 * job-fase.ts fala a língua do audiovisual ("Aguardando publicação" no vídeo
 * aprovado), e aqui aprovado é "Enviar ao cliente". Na edição, ela continua
 * valendo: revisão, ajuste e impedimento dizem mais que "Em edição".
 */
export function acaoDaGravacao(job: JobParaLeitura & { dataCaptacao?: string | Date | null; dataEvento?: string | Date | null; historicos?: HistoricoDaGravacao[] | null }, hoje: string): string {
  switch (passoDaGravacao(job)) {
    case "escalar":   return "Escalar o videomaker"
    case "confirmar": return "Aguardando o videomaker confirmar"
    case "material":  return faltaOMaterial(job, hoje) ? "Cobrar o material do videomaker" : "Aguardando a gravação"
    case "edicao":    return proximaAcao(job)
    case "enviar":    return "Enviar ao cliente"
    case "concluido": return foiCancelada(job) ? "Gravação cancelada" : "Enviado ao cliente"
  }
}

/**
 * De quem é a vez, no quadro e no card aberto. Igual a responsavelAtual, menos
 * no "Para enviar ao cliente": ali a vez é da gestão, que manda ao cliente, não
 * da social — em gravação externa não há publicação no meio.
 */
export function vezNaGravacao(job: JobParaLeitura & { gestor?: { nome: string } | null }): Responsavel {
  return passoDaGravacao(job) === "enviar"
    ? { papel: "Admin", nome: job.gestor?.nome ?? null }
    : responsavelAtual(job)
}

// ── Linha do tempo (card aberto) ─────────────────────────────────────────────
//
// Pedido do Giovani (29/10/2026), depois de abrir os cards na prévia: "ainda
// confuso; se tivesse um step, uma timeline". Duas trilhas no topo da ficha: a
// do vídeo (pedido → envio ao cliente) e a da nota do videomaker, que só
// aparece quando o material chega. O passo "agora" é o do PassoDaGravacao.

export type EstadoDoPasso = "feito" | "agora" | "depois" | "pulado"
export type PassoDaTrilha = { id: string; rotulo: string; estado: EstadoDoPasso; detalhe: string | null }

type JobDaLinha = PagamentoDoCard & {
  linkFinal?: string | null
  createdAt?: string | Date | null
  finalizadaEm?: string | Date | null
  dataCaptacao?: string | Date | null
  dataEvento?: string | Date | null
  edicaoPor?: string | null
  videomaker?: { nome: string } | null
  editor?: { nome: string } | null
  historicos?: { statusNovo: string; createdAt: string | Date; observacao?: string | null }[] | null
}

const diaCurto = (v: string | Date | null | undefined) => {
  const dia = momentoDoJob({ dataCaptacao: v ?? null })?.dia
  return dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : null
}
const nome1 = (n?: string | null) => n?.trim().split(/\s+/)[0] ?? null

/**
 * Quando o material chegou: a primeira mudança do histórico para a edição, para
 * enviar ou para a entrega. Encerrado e expirado não contam: são também o fim de
 * uma gravação cancelada, que nunca teve material.
 */
function chegadaDoMaterial(job: JobDaLinha): string | Date | null {
  const h = [...(job.historicos ?? [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  const chegou = (s: string) => {
    const etapa = (ETAPA_DO_STATUS as Record<string, EtapaDaGravacao>)[s]
    return etapa === "em_edicao" || etapa === "para_enviar" || ehStatusDeEntrega(s)
  }
  return h.find((x) => chegou(x.statusNovo))?.createdAt ?? null
}

export function trilhaDoVideo(job: JobDaLinha, hoje: string): PassoDaTrilha[] {
  const passo = passoDaGravacao(job)
  const gravou = passo !== "escalar" && passo !== "confirmar" && (passo !== "material" || faltaOMaterial(job, hoje))
  const atual =
    passo === "escalar" || passo === "confirmar" ? 1
    : passo === "material" ? (gravou ? 3 : 2)
    : passo === "edicao" ? 4
    : passo === "enviar" ? 5
    : 6
  const semNossaEdicao = job.edicaoPor === "videomaker" || job.edicaoPor === "sem_edicao"
  // O vídeo final veio direto, sem brutos: não houve edição nossa.
  const direto = atual > 4 && brutosPulados(job)
  const quando = momentoDoJob(job)
  if (foiCancelada(job)) {
    // Cancelada: fica o que aconteceu (pedido, quem foi escalado, material se
    // chegou); o resto não vai acontecer, e o envio diz por quê.
    const chegou = chegadaDoMaterial(job)
    return [
      { id: "pedido", rotulo: "Pedido", estado: "feito", detalhe: diaCurto(job.createdAt) },
      { id: "videomaker", rotulo: "Videomaker", estado: job.videomaker ? "feito" : "pulado", detalhe: nome1(job.videomaker?.nome) },
      { id: "gravacao", rotulo: "Gravação", estado: chegou ? "feito" : "pulado", detalhe: quando ? `${quando.dia.slice(8, 10)}/${quando.dia.slice(5, 7)}` : null },
      { id: "material", rotulo: "Material", estado: chegou ? "feito" : "pulado", detalhe: diaCurto(chegou) },
      { id: "edicao", rotulo: "Edição", estado: "pulado", detalhe: null },
      { id: "envio", rotulo: "Envio ao cliente", estado: "pulado", detalhe: "cancelada" },
    ]
  }
  const estado = (i: number): EstadoDoPasso => (i < atual ? "feito" : i === atual ? "agora" : "depois")
  return [
    { id: "pedido", rotulo: "Pedido", estado: "feito", detalhe: diaCurto(job.createdAt) },
    { id: "videomaker", rotulo: "Videomaker", estado: estado(1), detalhe: nome1(job.videomaker?.nome) ?? (atual === 1 ? "escalar" : null) },
    { id: "gravacao", rotulo: "Gravação", estado: estado(2), detalhe: quando ? `${quando.dia.slice(8, 10)}/${quando.dia.slice(5, 7)}` : null },
    { id: "material", rotulo: "Material", estado: estado(3), detalhe: atual > 3 ? diaCurto(chegadaDoMaterial(job)) : atual === 3 ? "falta chegar" : null },
    {
      id: "edicao",
      rotulo: "Edição",
      // Veio editado ou vai sem edição: o passo existe, mas não é nosso.
      estado: direto || (semNossaEdicao && atual > 4) ? "pulado" : semNossaEdicao && atual <= 4 ? "depois" : estado(4),
      detalhe: direto ? "final direto" : semNossaEdicao ? rotuloDaEdicao(job.edicaoPor) : nome1(job.editor?.nome),
    },
    { id: "envio", rotulo: "Envio ao cliente", estado: estado(5), detalhe: atual === 6 ? diaCurto(job.finalizadaEm) : null },
  ]
}

/** A trilha da nota, ou null antes de o material chegar (a nota ainda não foi pedida). */
export function trilhaDaNota(job: JobDaLinha): PassoDaTrilha[] | null {
  const nota = situacaoDaNota(job)
  if (!nota) return null
  const atual = { falta: 1, contestada: 1, recebida: 2, compras: 3, paga: 4 }[nota.etapa]
  const estado = (i: number): EstadoDoPasso => (i < atual ? "feito" : i === atual ? "agora" : "depois")
  return [
    { id: "pedida", rotulo: "Pedida", estado: "feito", detalhe: "WhatsApp" },
    { id: "recebida", rotulo: "Recebida", estado: estado(1), detalhe: nota.etapa === "contestada" ? "a refazer" : null },
    { id: "compras", rotulo: "Cadastrada para pagamento", estado: estado(2), detalhe: null },
    { id: "paga", rotulo: "Paga", estado: estado(3), detalhe: null },
  ]
}

// ── Tipo, brinde e o que levar ───────────────────────────────────────────────
//
// O pedido do WhatsApp já diz o tipo ("Treinamento presencial Supreme" é
// entrega de equipamento). A Débora pediu o brinde no pedido e no card (Giovani,
// 29/10/2026): quase toda entrega de equipamento leva (caixa mineira);
// demonstração, conteúdo e evento não — nem aparece a pergunta.

export type TipoDaGravacao = "entrega_equipamento" | "demonstracao" | "conteudo" | "evento"

export const TIPOS_DE_GRAVACAO: { id: TipoDaGravacao; rotulo: string; levaBrinde: boolean }[] = [
  { id: "entrega_equipamento", rotulo: "Entrega de equipamento", levaBrinde: true },
  { id: "demonstracao",        rotulo: "Demonstração",           levaBrinde: false },
  { id: "conteudo",            rotulo: "Conteúdo",               levaBrinde: false },
  { id: "evento",              rotulo: "Evento",                 levaBrinde: false },
]

export function ehTipoDeGravacao(v: unknown): v is TipoDaGravacao {
  return TIPOS_DE_GRAVACAO.some((t) => t.id === v)
}

export function rotuloDoTipoDeGravacao(v: string | null | undefined): string | null {
  return TIPOS_DE_GRAVACAO.find((t) => t.id === v)?.rotulo ?? null
}

/** O tipo pergunta pelo brinde? Só a entrega de equipamento. */
export function perguntaBrinde(tipo: string | null | undefined): boolean {
  return TIPOS_DE_GRAVACAO.find((t) => t.id === tipo)?.levaBrinde ?? false
}

/** "Brinde: caixa mineira · banner" — a linha "Levar" do card. Null sem nada. */
export function levarDaGravacao(j: { temBrinde?: boolean | null; brinde?: string | null; levar?: string | null }): string | null {
  const qual = j.brinde?.trim()
  const partes = [
    j.temBrinde ? (qual ? `Brinde: ${qual}` : "Brinde") : null,
    j.levar?.trim() || null,
  ].filter(Boolean)
  return partes.length ? partes.join(" · ") : null
}

// ── Entregas do videomaker ───────────────────────────────────────────────────
//
// Do videomaker chegam até três coisas (Giovani, 29/10/2026): o link do drive
// com os brutos (sempre), o vídeo pronto (quando a edição é dele) e a nota. Ele
// mesmo entrega pelo link do convite; a Débora anexa por ele se vier pelo
// WhatsApp. As duas portas usam esta regra.

/** O material está completo? Brutos sempre; o vídeo pronto só se a edição é dele. */
export function materialCompleto(j: { linkBrutos?: string | null; linkFinal?: string | null; edicaoPor?: string | null }): boolean {
  return !!j.linkBrutos?.trim() && (j.edicaoPor !== "videomaker" || !!j.linkFinal?.trim())
}

/** Para onde a gravação vai quando o material chega: nossa edição, ou direto para enviar. */
export function statusDoMaterial(edicaoPor: string | null | undefined): StatusInterno {
  return edicaoPor === "videomaker" || edicaoPor === "sem_edicao" ? "aprovado" : "brutos_enviados"
}

/** O começo da observação que o cancelamento grava no histórico (lib/cancelar-gravacao.ts). */
export const MARCA_DO_CANCELAMENTO = "Gravação cancelada"

/** Status que só existem depois de o vídeo ir para o cliente. */
export const STATUS_DE_ENTREGA = ["entregue_cliente", "postado", "contagem_15_dias_iniciada", "lembrete_15_dias_enviado"]

const ehStatusDeEntrega = (s: string) => STATUS_DE_ENTREGA.includes(s)

export type HistoricoDaGravacao = { statusNovo: string; observacao?: string | null }

/**
 * Cancelada. Encerrado e expirado também são o fim normal depois da entrega
 * (contagem de 15 dias → expirado → encerrado), então o status não basta. Com o
 * histórico a resposta é exata: a marca do cancelamento vence (mesmo com o
 * vídeo já no link), e entrega registrada quer dizer que não foi cancelada. Sem
 * marca nem entrega — gravação antiga, ou lista sem histórico —, vale o que
 * valia: encerrada sem vídeo no link.
 */
export function foiCancelada(job: { statusInterno: string; linkFinal?: string | null; historicos?: HistoricoDaGravacao[] | null }): boolean {
  if (job.statusInterno !== "encerrado" && job.statusInterno !== "expirado") return false
  const h = job.historicos ?? []
  if (h.some((x) => x.statusNovo === "encerrado" && x.observacao?.startsWith(MARCA_DO_CANCELAMENTO))) return true
  if (h.some((x) => ehStatusDeEntrega(x.statusNovo))) return false
  return !job.linkFinal?.trim()
}

/**
 * Ao cancelar: o videomaker confirmou e o material não chegou — pergunta se ele
 * cobra pelo cancelamento (lib/cancelar-gravacao.ts).
 */
export function perguntaCobranca(job: { statusInterno: string }): boolean {
  return etapaDaGravacao(job) === "agendado"
}

/** A gravação ainda espera o material? (agendada, antes da edição) */
export function esperaMaterial(job: { statusInterno: string }): boolean {
  return etapaDaGravacao(job) === "agendado"
}

/** Link http(s) de verdade — o que vem da página pública não é confiável. */
export function linkValido(v: string | null | undefined): boolean {
  if (!v?.trim()) return false
  try {
    const u = new URL(v.trim())
    return u.protocol === "https:" || u.protocol === "http:"
  } catch {
    return false
  }
}

// ── O vídeo final para o cliente ─────────────────────────────────────────────
//
// Desde 04/11/2026 (pedido do Giovani) o vídeo final pode ser subido no card,
// além de colado como link. O arquivo subido mora no bucket privado: o endereço
// dele (/api/midia/...) só abre com login. Para o cliente, ele vai com o token
// do link público da gravação — o mesmo do Compartilhar e da página
// /d/<token>, que lib/midia-acesso já aceita para o vídeo final daquela demanda.

/** O vídeo foi subido no NuFlow (bucket privado), e não colado como link de fora. */
export function videoNoNuflow(url: string | null | undefined): boolean {
  return !!url?.trim().startsWith("/api/midia/")
}

/**
 * O link do vídeo final que abre para o cliente, sem login. Link de fora
 * (Drive) segue como está; o arquivo subido ganha o endereço completo e o token
 * do link público. Sem link público ativo, o arquivo subido não tem como abrir
 * para quem não tem conta: null (nada de mandar um link que pede login).
 */
export function linkDoVideoParaOCliente(
  linkFinal: string | null | undefined,
  tokenPublico: string | null | undefined,
  base: string,
): string | null {
  const video = linkFinal?.trim()
  if (!video) return null
  if (!videoNoNuflow(video)) return video
  if (!tokenPublico) return null
  return `${base.trim().replace(/\/$/, "")}${video}?token=${encodeURIComponent(tokenPublico)}`
}

// ── Um lugar só para a mídia ─────────────────────────────────────────────────
//
// Giovani, 04/11/2026: "2 lugar para anexar a midia, temos que simplificar".
// Na gravação externa a mídia entra só pelo "Agora": os brutos no passo do
// material, o vídeo final na edição (e o vídeo pronto, quando a edição é do
// videomaker, junto com os brutos). Embaixo, em "Arquivos", fica um bloco só,
// de leitura, com o que já chegou — inclusive as pastas antigas
// (linkFolderBrutos e linkFolderFinal), que não têm mais campo no card. O mesmo
// link aparece uma vez. Corrigir é o "Trocar", que reabre o campo no "Agora".

/** O que o "Trocar" reabre no "Agora". */
export type TrocaNoAgora = "brutos" | "video"

export type ItemDeMidia = {
  /** O campo que o "Trocar" reabre. Pasta antiga não tem troca. */
  qual: TrocaNoAgora
  rotulo: string
  url: string
  /** É o vídeo final (não a pasta antiga): toca no player do card. */
  toca: boolean
  /** Subido no NuFlow (bucket privado): baixa por aqui. */
  noNuflow: boolean
  nomeArquivo: string | null
  /** O original enviado, quando houve conversão: é o que se baixa. */
  originalUrl: string | null
  /** Pasta de antes do "Agora" (linkFolderBrutos/linkFolderFinal): só leitura. */
  antigo: boolean
}

type ArquivoDoCard = { tipoArquivo: string; url: string; originalUrl?: string | null; nomeArquivo?: string | null }

/** O endereço sem o que muda à toa (o "?usp=sharing" do Drive, a barra no fim). */
function chaveDoLink(url: string): string {
  const t = url.trim()
  try {
    const u = new URL(t)
    u.searchParams.delete("usp")
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`
  } catch {
    return t.replace(/\/+$/, "")
  }
}

export function mesmoLink(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a?.trim() && !!b?.trim() && chaveDoLink(a) === chaveDoLink(b)
}

/** O registro do vídeo final subido (nome e original), se o linkFinal é um arquivo do card. */
export function arquivoDoVideoFinal(j: { linkFinal?: string | null; arquivos?: ArquivoDoCard[] | null }): ArquivoDoCard | null {
  const link = j.linkFinal?.trim()
  if (!link) return null
  return j.arquivos?.find((a) => a.tipoArquivo === "final" && (a.url === link || a.originalUrl === link)) ?? null
}

/** A mídia do card, na ordem em que chega: brutos, depois o vídeo final. */
export function midiaDaGravacao(j: {
  linkBrutos?: string | null
  linkFolderBrutos?: string | null
  linkFinal?: string | null
  linkFolderFinal?: string | null
  arquivos?: ArquivoDoCard[] | null
}): ItemDeMidia[] {
  const itens: ItemDeMidia[] = []
  const por = (qual: TrocaNoAgora, rotulo: string, url: string | null | undefined, antigo: boolean) => {
    const u = url?.trim()
    if (!u) return
    const igual = itens.find((i) => mesmoLink(i.url, u))
    if (igual) {
      // Sem edição, os brutos são o vídeo final: uma linha que diz as duas coisas.
      if (qual === "video" && !antigo && !igual.antigo && !igual.toca) Object.assign(igual, { rotulo: "Brutos e vídeo final", toca: true })
      return
    }
    // A pasta antiga é pasta, não vídeo: abre, não toca.
    const ehVideo = qual === "video" && !antigo
    // O arquivo subido (brutos ou vídeo) dá o nome e o original para baixar.
    const arquivo = antigo ? null : arquivoDoLink(j.arquivos, qual === "video" ? "final" : "bruto", u)
    itens.push({
      qual,
      rotulo,
      url: u,
      toca: ehVideo,
      noNuflow: videoNoNuflow(u),
      nomeArquivo: arquivo?.nomeArquivo?.trim() || null,
      originalUrl: arquivo?.originalUrl ?? null,
      antigo,
    })
  }
  // O que vale hoje entra antes das pastas antigas: uma pasta antiga com o
  // mesmo link do vídeo final não pode "engolir" o vídeo (revisão do #134,
  // 05/11/2026). O vídeo ficava preso numa linha "pasta antiga" sem "Trocar".
  por("brutos", "Brutos", j.linkBrutos, false)
  por("video", "Vídeo final", j.linkFinal, false)
  por("brutos", "Pasta do material bruto", j.linkFolderBrutos, true)
  por("video", "Pasta do material pronto", j.linkFolderFinal, true)
  return itens
}

/**
 * O que gravar quando chegam os brutos. Sem edição, os brutos são o vídeo
 * final: o link vai junto, enquanto o vídeo final for o dos brutos.
 */
export function patchDosBrutos(
  j: { edicaoPor?: string | null; linkBrutos?: string | null; linkFinal?: string | null },
  valor: string,
): { linkBrutos: string; linkFinal?: string } {
  const segue = j.edicaoPor === "sem_edicao" && (!j.linkFinal?.trim() || mesmoLink(j.linkFinal, j.linkBrutos))
  return { linkBrutos: valor, ...(segue ? { linkFinal: valor } : {}) }
}

/**
 * Completou o material agora? Então a gravação anda junto, como na entrega
 * pelo link do convite (lib/entrega-da-gravacao.ts). Senão, null: só grava.
 */
export function statusAoGravarMaterial(
  job: { statusInterno: string; edicaoPor?: string | null; linkBrutos?: string | null; linkFinal?: string | null },
  patch: { linkBrutos?: string | null; linkFinal?: string | null },
): StatusInterno | null {
  return esperaMaterial(job) && materialCompleto({ ...job, ...patch }) ? statusDoMaterial(job.edicaoPor) : null
}

// ── O vídeo final direto, sem os brutos ──────────────────────────────────────
//
// Giovani, 10/12/2026: "às vezes eu não quero colocar o bruto, eu quero colocar
// direto o arquivo final". A gestão diz, na ficha, "estou enviando os arquivos
// finais": o vídeo final entra sem brutos e a gravação vai do agendado direto
// para "Para enviar ao cliente" (`aprovado`, o mesmo status do vídeo editado
// pelo videomaker e de soltar o card nessa coluna). "Em edição" fica de fora:
// o vídeo já está pronto. O histórico leva a MARCA_DO_FINAL_DIRETO, que é
// como a ficha sabe, depois, que os brutos foram pulados e não esquecidos.
//
// Sem edição ("vão os brutos") não entra: ali os brutos JÁ são o vídeo final,
// e mandá-los como brutos leva ao mesmo lugar.

/** Para onde a gravação vai com o vídeo final direto: Para enviar ao cliente. */
export const STATUS_DO_FINAL_DIRETO: StatusInterno = "aprovado"

/** O começo da observação do histórico no vídeo final direto (lib/mudar-status.ts). */
export const MARCA_DO_FINAL_DIRETO = "Brutos pulados"
export const OBSERVACAO_DO_FINAL_DIRETO = `${MARCA_DO_FINAL_DIRETO}: o vídeo final foi enviado direto, sem os brutos.`

/** Algum bruto no card: o link, a pasta antiga ou um arquivo registrado. */
export function temBrutos(j: { linkBrutos?: string | null; linkFolderBrutos?: string | null; arquivos?: { tipoArquivo: string }[] | null }): boolean {
  return !!j.linkBrutos?.trim() || !!j.linkFolderBrutos?.trim() || !!j.arquivos?.some((a) => a.tipoArquivo === "bruto")
}

/** A gravação aceita o vídeo final direto agora? Espera o material, sem brutos, e tem edição. */
export function podeFinalDireto(job: {
  statusInterno: string
  edicaoPor?: string | null
  linkBrutos?: string | null
  linkFolderBrutos?: string | null
  arquivos?: { tipoArquivo: string }[] | null
}): boolean {
  return esperaMaterial(job) && job.edicaoPor !== "sem_edicao" && !temBrutos(job)
}

/** Os brutos foram pulados de propósito (vídeo final direto) e não chegaram depois. */
export function brutosPulados(job: { linkBrutos?: string | null; historicos?: HistoricoDaGravacao[] | null }): boolean {
  return !job.linkBrutos?.trim() && !!job.historicos?.some((h) => h.observacao?.startsWith(MARCA_DO_FINAL_DIRETO))
}

/**
 * Os links colados, um por linha (Giovani, 10/12/2026: "colar tudo ali").
 * Linha em branco some; o mesmo link duas vezes entra uma. `invalidos` são as
 * linhas que não são link http(s), para a tela dizer quais.
 */
export function linksColados(texto: string): { validos: string[]; invalidos: string[] } {
  const validos: string[] = []
  const invalidos: string[] = []
  for (const linha of texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    if (!linkValido(linha)) invalidos.push(linha)
    else if (!validos.some((v) => mesmoLink(v, linha))) validos.push(linha)
  }
  return { validos, invalidos }
}

// ── O bloco "Arquivos" da ficha ──────────────────────────────────────────────
//
// Giovani, 05/11/2026: "colocar os anexar links de arquivos como na interface
// ... a aba la embaixo de arquivo pode remover pq vamos subir para cima". O
// bloco "Arquivos" sobe para a coluna da esquerda da ficha: é o lugar único de
// VER e de MANDAR o material, e cada linha diz também o que as "Entregas do
// videomaker" diziam (chegou, falta, depois da gravação). Uma linha por coisa:
// os brutos, o vídeo (final ou pronto) e as pastas antigas que não repetem um
// link já mostrado (midiaDaGravacao). A nota fiscal fica no componente.

export type ItemDosArquivos = {
  /** O campo que a linha manda ou troca. */
  qual: TrocaNoAgora
  rotulo: string
  estado: "feito" | "falta" | "depois" | "pulado"
  /** A frase curta da direita: "chegou", "falta", "depois da gravação"... */
  situacao: string
  /** O que chegou: link ou arquivo. null = ainda não. */
  midia: ItemDeMidia | null
  /** Oferece mandar (o que falta) ou trocar (o que chegou). Pasta antiga: não. */
  podeMandar: boolean
  /** A etapa espera esta linha agora: o campo já vem aberto. */
  agora: boolean
  /** Linha do vídeo: oferece mandar o vídeo final direto, pulando os brutos (podeFinalDireto). */
  finalDireto?: boolean
}

export function itensDosArquivos(
  job: {
    statusInterno: string
    edicaoPor?: string | null
    linkBrutos?: string | null
    linkFolderBrutos?: string | null
    linkFinal?: string | null
    linkFolderFinal?: string | null
    dataCaptacao?: string | Date | null
    dataEvento?: string | Date | null
    historicos?: HistoricoDaGravacao[] | null
    arquivos?: ArquivoDoCard[] | null
  },
  hoje: string,
): ItemDosArquivos[] {
  const midia = midiaDaGravacao(job)
  const etapa = etapaDaGravacao(job)
  const cancelada = foiCancelada(job)
  const material = esperaMaterial(job)
  // Antes do dia da gravação nada falta ainda (faltaOMaterial).
  const antes = etapa === "a_agendar" || (material && !faltaOMaterial(job, hoje))
  const brutos = midia.find((m) => m.qual === "brutos" && !m.antigo) ?? null
  const video = midia.find((m) => m.qual === "video" && !m.antigo) ?? null
  // Sem edição, os brutos são o vídeo final: uma linha só.
  const juntos = !!brutos?.toca
  const pulados = !brutos && brutosPulados(job)
  const direto = podeFinalDireto(job)
  const itens: ItemDosArquivos[] = []

  if (brutos || !cancelada) itens.push({
    qual: "brutos",
    rotulo: juntos ? "Brutos e vídeo final" : "Brutos",
    estado: brutos ? "feito" : pulados ? "pulado" : antes ? "depois" : "falta",
    situacao: brutos ? "chegou" : pulados ? "pulados: o final foi direto" : antes ? "depois da gravação" : "falta",
    midia: brutos,
    podeMandar: !!brutos || (!cancelada && etapa !== "a_agendar"),
    agora: !brutos && !pulados && material && !antes,
  })

  if (!juntos) {
    const rotulo = job.edicaoPor === "videomaker" ? "Vídeo pronto" : "Vídeo final"
    if (video) {
      itens.push({ qual: "video", rotulo, estado: "feito", situacao: "chegou", midia: video, podeMandar: true, agora: false, finalDireto: direto })
    } else if (!cancelada) {
      if (job.edicaoPor === "sem_edicao") {
        itens.push({ qual: "video", rotulo, estado: "pulado", situacao: "sem edição: vão os brutos", midia: null, podeMandar: false, agora: false })
      } else if (job.edicaoPor === "videomaker") {
        // A edição é dele: o vídeo pronto chega com os brutos, no material.
        itens.push({
          qual: "video", rotulo, estado: antes ? "depois" : "falta", situacao: antes ? "depois da gravação" : "falta",
          midia: null, podeMandar: etapa !== "a_agendar", agora: material && !antes, finalDireto: direto,
        })
      } else {
        const depoisDaEdicao = etapa === "em_edicao" || etapa === "para_enviar" || etapa === "concluido"
        itens.push({
          qual: "video", rotulo,
          estado: depoisDaEdicao ? "falta" : "depois",
          situacao: depoisDaEdicao ? "falta" : job.edicaoPor === "equipe" ? "nós editamos, depois da edição" : "depois da edição",
          midia: null, podeMandar: depoisDaEdicao, agora: etapa === "em_edicao" || etapa === "para_enviar", finalDireto: direto,
        })
      }
    }
  }

  for (const m of midia.filter((x) => x.antigo)) {
    itens.push({ qual: m.qual, rotulo: m.rotulo, estado: "feito", situacao: "pasta antiga", midia: m, podeMandar: false, agora: false })
  }
  return itens
}

/** O registro do arquivo subido para este link (brutos ou vídeo), se o link é um arquivo do card. */
export function arquivoDoLink(
  arquivos: ArquivoDoCard[] | null | undefined,
  tipo: "bruto" | "final",
  link: string | null | undefined,
): ArquivoDoCard | null {
  const l = link?.trim()
  if (!l) return null
  return arquivos?.find((a) => a.tipoArquivo === tipo && (a.url === l || a.originalUrl === l)) ?? null
}
