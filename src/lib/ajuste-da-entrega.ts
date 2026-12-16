// O ajuste pedido numa entrega — o que volta para a edição, como aparece e
// quem fica sabendo (Giovani, 16/12/2026).
//
// "Eu fiz a revisão, voltei com o vídeo para editar, e esse fluxo não está
// legal. Eu teria que excluir o vídeo de novo." Até aqui, pedir ajuste deixava
// o card parado na coluna Aprovação, o vídeo reprovado seguia entre as
// entregas do card, e quem mandava a nova versão precisava arrastar o card
// para Edição e apagar o vídeo velho à mão.
//
// Agora (lib/responder-aprovacao.ts):
//   - o card volta para a Edição num passo só (`ajuste_solicitado` mora na
//     coluna Edição — lib/status.ts);
//   - a versão reprovada sai das entregas do card. O arquivo continua no
//     armazenamento e na aprovação daquela versão (é o "Comparar com a
//     anterior" do link do cliente), mas deixa de contar como vídeo final;
//   - o texto do ajuste, quem pediu e quando ficam no histórico.
//
// Função pura: sem banco, para o teste provar a regra.

/**
 * Status em que um ajuste pedido ainda está por fazer. `ajuste_solicitado` é o
 * caminho normal; os outros cobrem quem arrastou o card dentro da Edição
 * depois do pedido — o ajuste continua lá até a nova versão sair.
 */
export const STATUS_COM_AJUSTE_EM_ABERTO = [
  "ajuste_solicitado",
  "editor_atribuido",
  "fila_edicao",
  "editando",
] as const

/** A última versão enviada, como o banco a guarda (AprovacaoVideo). */
export type UltimaVersao = {
  status: string
  comentario: string | null
  aprovadoPor: string | null
  /** Quando a versão foi respondida (o pedido de ajuste é a resposta). */
  updatedAt: Date | string
}

export type AjusteEmAberto = {
  /** O texto inteiro do pedido. */
  comentario: string
  /** Uma linha, para o card do quadro. */
  resumo: string
  /** "Julie" ou "o cliente (pelo link)". */
  pedidoPor: string
  /** ISO, quando o ajuste foi pedido. */
  quando: string
}

/** Quem pediu o ajuste, em palavras. Pelo link o cliente pode não digitar o nome. */
export function quemPediuOAjuste(aprovadoPor: string | null | undefined): string {
  const nome = aprovadoPor?.trim()
  return nome ? nome : "o cliente (pelo link)"
}

/** O pedido numa linha: sem quebras, e cortado no fim de uma palavra. */
export function resumoDoAjuste(texto: string | null | undefined, max = 90): string {
  const linha = (texto ?? "").replace(/\s+/g, " ").trim()
  if (linha.length <= max) return linha
  const corte = linha.slice(0, max)
  const espaco = corte.lastIndexOf(" ")
  return `${(espaco > max * 0.6 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:]+$/, "")}…`
}

/**
 * O ajuste que está esperando a nova versão, ou null. Vale quando a última
 * versão voltou com ajuste e o card ainda está na edição.
 */
export function ajusteEmAberto(d: { statusInterno: string; ultima?: UltimaVersao | null }): AjusteEmAberto | null {
  const u = d.ultima
  if (!u || u.status !== "feedback_solicitado") return null
  if (!(STATUS_COM_AJUSTE_EM_ABERTO as readonly string[]).includes(d.statusInterno)) return null
  const comentario = u.comentario?.trim() || "Ajuste pedido, sem detalhe."
  return {
    comentario,
    resumo: resumoDoAjuste(comentario),
    pedidoPor: quemPediuOAjuste(u.aprovadoPor),
    quando: new Date(u.updatedAt).toISOString(),
  }
}

/**
 * Os arquivos do card que SÃO a versão reprovada: o vídeo final cujo endereço é
 * o da aprovação. Depois da conversão para MP4 o endereço do arquivo vira o da
 * prévia e o original fica em `originalUrl` — por isso olha os dois.
 *
 * Só vídeo final. A arte do Growth é um carrossel aprovado de uma vez: o
 * designer troca a peça que precisa, e apagar todas obrigaria a subir de novo
 * as que estavam certas.
 */
export function arquivosDaVersaoReprovada(
  arquivos: { id: string; tipoArquivo: string; url: string; originalUrl?: string | null }[],
  urlDaVersao: string,
): string[] {
  const alvo = urlDaVersao.trim()
  if (!alvo) return []
  return arquivos
    .filter((a) => a.tipoArquivo === "final" && (a.url === alvo || a.originalUrl === alvo))
    .map((a) => a.id)
}

const dataCurta = (d: Date | string) =>
  new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })

/**
 * O aviso a quem pediu quando sai a versão nova. Antes saíam dois — "vídeo
 * pronto" da rota do link e "pronto para revisão" do quadro — e nenhum dizia
 * que era a resposta ao ajuste.
 */
export function avisoDaVersaoNova(p: {
  primeiroNome: string
  codigo: string
  titulo: string
  link: string
  dias: number
  ehArte: boolean
  versao: number
  /** A versão anterior, quando voltou com ajuste. Sem ela é a primeira entrega. */
  ajuste?: { comentario: string | null; quando: Date | string } | null
}): string {
  const peca = p.ehArte ? "a arte" : "o vídeo"
  const ref = `*${p.codigo}* — ${p.titulo}`
  if (!p.ajuste) {
    return `🎥 *NuFlow — ${p.ehArte ? "Arte pronta" : "Vídeo pronto"} para aprovação!*\n\nOi ${p.primeiroNome}! ${p.ehArte ? "A arte" : "O vídeo"} da sua demanda está pronto.\n\n📋 ${ref}\n\n🔗 Assista e aprove, ou peça ajuste, pelo link:\n${p.link}\n\n_Válido por ${p.dias} dias._`
  }
  const pedido = resumoDoAjuste(p.ajuste.comentario, 160)
  return `🔁 *Nova versão para aprovar (versão ${p.versao})*\n\nOi ${p.primeiroNome}! Fizemos o ajuste pedido em ${dataCurta(p.ajuste.quando)} e ${peca} está pronto de novo.\n\n📋 ${ref}${pedido ? `\n💬 Ajuste pedido: _"${pedido}"_` : ""}\n\n👉 Assista e *aprove*, ou peça *outro ajuste*, pelo link:\n${p.link}\n\n_Válido por ${p.dias} dias._`
}

/**
 * Chave do aviso "a peça está pronta para você aprovar", por link e pessoa:
 * a rota do link e o quadro (revisao_pendente) mandam a mesma notícia, e a
 * fila do WhatsApp (chave única) deixa sair só a primeira.
 */
export function chaveDaEntregaPronta(link: string, telefone: string, dia = new Date().toISOString().slice(0, 10)): string {
  const token = link.split("/").pop()?.split(/[?#]/)[0] ?? link
  return `entrega:${token.slice(-40)}:${telefone.replace(/\D/g, "").slice(-8)}:${dia}`
}

/** O texto do ajuste para quem faz a peça e para a gestão — uma mensagem por pessoa. */
export function avisoDoAjuste(p: {
  codigo: string
  titulo: string
  pedidoPor: string
  /** Alguém da equipe pediu (por dentro); sem isto foi o cliente pelo link. */
  porDentro: boolean
  comentario: string | null
  /** Quem ficou com o card na edição, quando há. */
  quemEdita: string | null
  ehArte: boolean
}): string {
  const titulo = `📋 *${p.codigo}* — ${p.titulo}`
  const quem = p.porDentro ? `👤 Pedido por: ${p.pedidoPor}` : `👤 Pedido pelo cliente${p.pedidoPor !== quemPediuOAjuste(null) ? ` (${p.pedidoPor})` : ""}`
  const volta = `O card voltou para *Edição*${p.quemEdita ? ` com ${p.quemEdita}` : ""}. A versão reprovada saiu das entregas — é só mandar a nova pelo card.`
  return `🔄 *Ajuste pedido${p.ehArte ? " na arte" : " no vídeo"}*\n\n${titulo}\n${quem}\n💬 "${p.comentario?.trim() || "Ajuste solicitado"}"\n\n${volta}`
}
