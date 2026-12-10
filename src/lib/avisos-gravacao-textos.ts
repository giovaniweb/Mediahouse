// Quem recebe o quê nas Gravações Externas, e com que texto — sem banco, para
// testar de verdade (tests/unit/avisos-gravacao.spec.ts). Quem envia é
// lib/avisos-gravacao.ts.
//
// A tabela é a que o Giovani aprovou em 29/10/2026:
//
//   operação (quem tem "Opera Gravações Externas", a Débora): o dia a dia —
//     entrou para agendar, confirmou, recusou, material, nota, pronta;
//   gestão (admin, gestor, quem recebe tudo): só quando trava — recusa,
//     sem videomaker perto da data, material atrasado, nota parada;
//   videomaker: véspera, a colinha no dia (do kit), cobrança do material, e a
//     nota dele: recebida, cadastrada para pagamento e paga (12/11/2026, com a
//     arte de cada momento — lib/avisos-arte.ts);
//   cliente: confirmou o agendamento e o vídeo pronto;
//   quem pediu: entregue.
//
// Textos na regra de lib/whatsapp.ts: a primeira linha diz o que aconteceu e o
// que fazer, no máximo um emoji, o código junto do nome, o link sozinho.
import { diasEntre, somarDias } from "./datas"
import { momentoDoJob, ondeDoJob, rotuloDoMomento } from "./ficha-do-job"
import { etapaDaGravacao, levarDaGravacao, materialChegouAgora, videoNoNuflow } from "./etapas-da-gravacao"

export type EventoDaGravacao =
  | "entrou" | "confirmada" | "recusada" | "material" | "material_parcial" | "nota_recebida" | "pronta" | "concluida" | "nota_cadastrada" | "nota_paga"
export type RegraDaGravacao = "vespera" | "dia" | "sem_material" | "material_travado" | "sem_videomaker" | "nota_parada"
export type PapelDoAviso = "operacao" | "gestao" | "videomaker" | "cliente" | "solicitante"
export type Mensagens = Partial<Record<PapelDoAviso, string>>

export type DadosDoAviso = {
  codigo: string
  titulo: string
  statusInterno: string
  clienteFinalNome?: string | null
  edicaoPor?: string | null
  tipoGravacao?: string | null
  temBrinde?: boolean | null
  brinde?: string | null
  levar?: string | null
  dataCaptacao?: string | Date | null
  dataEvento?: string | Date | null
  localGravacao?: string | null
  localEvento?: string | null
  /** A cidade da demanda (vai na descrição do trabalho do e-mail da nota). */
  cidade?: string | null
  linkFinal?: string | null
  videomakerId?: string | null
  videomaker?: { nome: string } | null
  /** O link do convite: é por ele que o videomaker entrega. */
  linkEntrega?: string | null
  /** A colinha do dia, já preenchida (lib/kit-videomaker.ts). Sem ela, o dia não avisa. */
  colinha?: string | null
  /** A página de acompanhamento de quem pediu (lib/acompanhamento-gravacao.ts). */
  linkAcompanhamento?: string | null
  /**
   * O vídeo final que abre para o cliente sem login (linkDoVideoParaOCliente):
   * o arquivo subido no card vai com o token do link público.
   */
  linkVideoCliente?: string | null
  /**
   * Quantos vídeos finais a página de acompanhamento mostra (a mesma regra da
   * página: arquivosDoVideoDaGravacao). Com dois ou mais, o cliente recebe a
   * página, e não o link de um vídeo só.
   */
  videosFinais?: number | null
  /** O card no NuFlow, para a operação abrir direto (/jobs/<id>). */
  linkCard?: string | null
  /** Os brutos que o videomaker mandou (o drive dele). */
  linkBrutos?: string | null
  /**
   * A nota fiscal do videomaker: o arquivo pelo nosso endereço, com a
   * credencial daquele envio (comToken) — abre sem login e sem expor o bucket.
   */
  linkNota?: string | null
}

const cliente = (d: DadosDoAviso) => d.clienteFinalNome?.trim() || d.titulo
const ref = (d: DadosDoAviso) => `${cliente(d)} (${d.codigo})`
const nome1 = (d: DadosDoAviso) => d.videomaker?.nome?.trim().split(/\s+/)[0] ?? "O videomaker"
const quando = (d: DadosDoAviso) => {
  const m = momentoDoJob(d)
  return m ? rotuloDoMomento(m) : "data a confirmar"
}
const onde = (d: DadosDoAviso) => d.localGravacao?.trim() || d.localEvento?.trim() || null
// O link que vai para o cliente. O endereço do arquivo subido (/api/midia/...)
// pede login e nem tem o domínio: sem o link pronto para ele, não vai link.
const videoDoCliente = (d: DadosDoAviso) => d.linkVideoCliente?.trim() || (videoNoNuflow(d.linkFinal) ? null : d.linkFinal?.trim() || null)

// Card com mais de um vídeo final (as miniaturas do #135): o link de um vídeo
// só deixava os outros de fora. A página de acompanhamento (/d/<token>) mostra
// todos, então é ela que vai. Sem a página ativa, vai o vídeo, como antes.
const paginaDosVideos = (d: DadosDoAviso) =>
  (d.videosFinais ?? 0) >= 2 ? d.linkAcompanhamento?.trim() || null : null

/** O aviso ao cliente de que o vídeo foi enviado; null quando não há link para ele. */
export function avisoDoVideoAoCliente(d: DadosDoAviso): string | null {
  const pagina = paginaDosVideos(d)
  if (pagina) return `Olá! Os ${d.videosFinais} vídeos da sua gravação estão prontos:\n${pagina}`
  const video = videoDoCliente(d)
  return video ? `Olá! O vídeo da sua gravação está pronto:\n${video}` : null
}

// O link que a operação abre: só http(s) de verdade. O arquivo nosso
// (/api/midia/...) não vai cru — ela abre pelo card.
const linkDeFora = (v: string | null | undefined) => {
  const t = v?.trim()
  return t && /^https?:\/\//i.test(t) ? t : null
}

/**
 * Os links de uma entrega do videomaker, na ordem em que a operação usa: os
 * brutos, o vídeo pronto (quando é outro link) e o card. Serve ao WhatsApp e
 * ao e-mail (lib/avisos-entrega-videomaker.ts).
 */
export function linksDaEntrega(d: DadosDoAviso): { rotulo: string; url: string }[] {
  const brutos = linkDeFora(d.linkBrutos)
  // O vídeo final direto, sem brutos (10/12/2026): o link que há é o do final.
  const direto = !d.linkBrutos?.trim()
  const video = d.edicaoPor === "videomaker" || direto ? linkDeFora(d.linkFinal) : null
  return [
    brutos && { rotulo: "Brutos", url: brutos },
    video && video !== brutos && { rotulo: d.edicaoPor === "videomaker" ? "Vídeo pronto" : "Vídeo final", url: video },
    linkDeFora(d.linkCard) && { rotulo: "No NuFlow", url: d.linkCard!.trim() },
  ].filter((l): l is { rotulo: string; url: string } => !!l)
}

/** Os links da nota: o arquivo e o card. */
export function linksDaNota(d: DadosDoAviso): { rotulo: string; url: string }[] {
  return [
    linkDeFora(d.linkNota) && { rotulo: "Nota fiscal", url: d.linkNota!.trim() },
    linkDeFora(d.linkCard) && { rotulo: "No NuFlow", url: d.linkCard!.trim() },
  ].filter((l): l is { rotulo: string; url: string } => !!l)
}

// Cada link na própria linha, com o rótulo em cima (regra de lib/whatsapp.ts).
const comLinks = (texto: string, links: { rotulo: string; url: string }[]) =>
  [texto, ...links.map((l) => `${l.rotulo}:\n${l.url}`)].join("\n\n")

/** O que ainda falta da entrega do videomaker, ou null quando nada falta. */
export function faltaDaEntrega(d: DadosDoAviso): string | null {
  if (!d.linkBrutos?.trim()) return "os brutos"
  if (d.edicaoPor === "videomaker" && !d.linkFinal?.trim()) return "o vídeo pronto"
  return null
}

const EDICAO_NA_CONFIRMACAO: Record<string, string> = {
  equipe: "os brutos (a edição é nossa)",
  videomaker: "os brutos e o vídeo pronto (a edição é sua)",
  sem_edicao: "os brutos (sem edição, vão direto para o cliente)",
}

/**
 * A confirmação para o videomaker que aceitou (reclamação do Gabriel Landin,
 * 13/11/2026: aceitava e o descritivo sumia). Um resumo para consultar depois:
 * quando, onde, o que levar e entregar, o prazo e o link que mostra tudo.
 * O prazo é o da cobrança da rotina (regrasDaGravacao → sem_material): os
 * brutos são esperados até o dia seguinte à gravação.
 */
export function confirmacaoAoVideomaker(d: DadosDoAviso): string {
  const m = momentoDoJob(d)
  const { endereco, cidade } = ondeDoJob(d)
  const levar = levarDaGravacao(d)
  const entregar = EDICAO_NA_CONFIRMACAO[d.edicaoPor ?? ""] ?? "os brutos"
  const nome = d.videomaker?.nome?.trim().split(/\s+/)[0]
  return [
    `🎉 Parabéns${nome ? `, ${nome}` : ""}! Você está confirmado na gravação ${ref(d)}.`,
    [
      `Quando: ${m ? rotuloDoMomento(m) : "data a combinar com a equipe"}`,
      `Onde: ${endereco ?? "local a combinar com a equipe"}`,
      cidade && `Cidade: ${cidade}`,
      levar && `Levar: ${levar}`,
      `Entregar: ${entregar}`,
      m ? `Prazo: brutos até ${rotuloDoMomento({ dia: somarDias(m.dia, 1), hora: null })}, o dia seguinte à gravação` : "Prazo: brutos até o dia seguinte à gravação",
    ].filter(Boolean).join("\n"),
    d.linkEntrega && `Tudo sobre o job (briefing, kit e pagamento) e a entrega do material:\n${d.linkEntrega}`,
  ].filter(Boolean).join("\n\n")
}

export function mensagensDoEvento(evento: EventoDaGravacao, d: DadosDoAviso): Mensagens {
  switch (evento) {
    case "entrou":
      return { operacao: `📋 Nova gravação para agendar: ${ref(d)}, ${quando(d)}.\n\nEscale o videomaker no NuFlow.` }
    case "confirmada":
      return {
        operacao: `✅ ${nome1(d)} confirmou a gravação de ${ref(d)}, ${quando(d)}.`,
        cliente: [
          `Olá! Sua gravação está confirmada: ${quando(d)}, com ${d.videomaker?.nome ?? "o nosso videomaker"}.`,
          onde(d) && `Local: ${onde(d)}`,
          "Qualquer mudança, fale com a nossa equipe.",
        ].filter(Boolean).join("\n"),
        // O resumo do job para o videomaker consultar depois (13/11/2026).
        videomaker: confirmacaoAoVideomaker(d),
      }
    case "recusada": {
      const texto = `⚠️ ${nome1(d)} recusou a gravação de ${ref(d)}, ${quando(d)}.\n\nEscale outro videomaker.`
      return { operacao: texto, gestao: texto }
    }
    case "material":
      // O vídeo final direto (10/12/2026): nada de falar de brutos que não vieram.
      if (!d.linkBrutos?.trim() && d.linkFinal?.trim()) return {
        operacao: comLinks(`🎬 Vídeo final recebido de ${ref(d)}, direto, sem os brutos. Pronto para enviar ao cliente.`, linksDaEntrega(d)),
      }
      return {
        operacao: comLinks(`📁 Material recebido de ${ref(d)}. ${d.statusInterno === "aprovado" ? "Pronto para enviar ao cliente." : "Vai para a edição."}`, linksDaEntrega(d)),
      }
    case "material_parcial": {
      // Uma parte da entrega (a edição é dele e ainda falta a outra): a
      // operação sabe na hora, com o link do que chegou.
      const falta = faltaDaEntrega(d)
      return { operacao: comLinks(`📁 ${nome1(d)} mandou material de ${ref(d)}.${falta ? ` Falta ${falta}.` : ""}`, linksDaEntrega(d)) }
    }
    case "nota_recebida":
      return {
        operacao: comLinks(`🧾 A nota de ${nome1(d)} chegou: ${ref(d)}.\n\nCadastre para pagamento e marque no NuFlow.`, linksDaNota(d)),
        // O videomaker sabe que a nota chegou certa (Giovani, 12/11/2026).
        videomaker: `✅ Recebemos a sua nota fiscal: gravação ${ref(d)}.\n\nAvisamos aqui quando ela for cadastrada para pagamento.`,
      }
    case "nota_cadastrada":
      return { videomaker: `🗂️ Sua nota foi cadastrada para pagamento: gravação ${ref(d)}.\n\nAvisamos aqui quando o pagamento sair.` }
    case "pronta":
      return { operacao: `🎬 Vídeo pronto: ${ref(d)}.\n\nEnvie ao cliente e marque como enviado.` }
    case "concluida":
      return {
        ...(avisoDoVideoAoCliente(d) ? { cliente: avisoDoVideoAoCliente(d)! } : {}),
        solicitante: [`✔️ Gravação entregue ao cliente: ${ref(d)}.`, d.linkAcompanhamento && `Acompanhamento:\n${d.linkAcompanhamento}`].filter(Boolean).join("\n\n"),
        // Parabéns de job finalizado (12/11/2026): vai com a arte do polvo.
        videomaker: `🏆 Parabéns! A gravação ${ref(d)} foi concluída e entregue ao cliente. Obrigado pelo trabalho!`,
      }
    case "nota_paga":
      return { videomaker: `💸 Pagamento feito: gravação ${ref(d)}. Obrigado pelo trabalho!` }
  }
}

/**
 * Os avisos de quando a gravação é cancelada (lib/cancelar-gravacao.ts). O
 * videomaker convidado ou confirmado fica sabendo — ele separou a agenda — e,
 * se cobra pelo cancelamento, recebe junto o link para mandar a nota da taxa.
 * A operação fica com o motivo.
 */
export function mensagensDoCancelamento(d: DadosDoAviso, c: { motivo: string; avisaVideomaker: boolean; linkNota?: string | null }): Mensagens {
  const texto = `❌ Gravação cancelada: ${ref(d)}, ${quando(d)}.`
  return {
    ...(c.avisaVideomaker ? {
      videomaker: c.linkNota ? `${texto}\n\nMande a nota da taxa de cancelamento por aqui:\n${c.linkNota}` : `${texto} Pode liberar a sua agenda.`,
    } : {}),
    operacao: [texto, `Motivo: ${c.motivo}`, c.linkNota && "O videomaker cobra o cancelamento: a nota dele foi pedida."].filter(Boolean).join("\n"),
  }
}

/**
 * Os avisos de calendário que valem hoje. Cada um sai uma vez no dia em que
 * vale (a rotina roda de manhã); os de trava saem só no dia em que travou,
 * para não virar cobrança diária na cabeça de quem só quer saber do problema.
 */
export function regrasDaGravacao(
  d: DadosDoAviso,
  hoje: string,
  /** Quando a nota chegou e ainda não foi cadastrada para pagamento (dia em São Paulo). */
  notaRecebidaEm?: string | null,
): RegraDaGravacao[] {
  const etapa = etapaDaGravacao(d)
  const dia = momentoDoJob(d)?.dia ?? null
  const regras: RegraDaGravacao[] = []
  if (dia && etapa === "agendado") {
    if (dia === somarDias(hoje, 1)) regras.push("vespera")
    if (dia === hoje && d.statusInterno !== "captacao_realizada") regras.push("dia")
    const depois = diasEntre(dia, hoje)
    if (depois === 1 || depois === 2) regras.push("sem_material")
    if (depois === 3) regras.push("material_travado")
  }
  if (dia && etapa === "a_agendar" && !d.videomakerId) {
    const faltam = diasEntre(hoje, dia)
    if (faltam >= 0 && faltam <= 2) regras.push("sem_videomaker")
  }
  if (notaRecebidaEm && diasEntre(notaRecebidaEm, hoje) === 5) regras.push("nota_parada")
  return regras
}

const EDICAO_NA_VESPERA: Record<string, string> = {
  equipe: "A edição é nossa: depois, mande só os brutos.",
  videomaker: "A edição é sua: depois, mande os brutos e o vídeo pronto.",
  sem_edicao: "Sem edição: depois, mande os brutos.",
}

export function mensagensDaRegra(regra: RegraDaGravacao, d: DadosDoAviso, hoje: string): Mensagens {
  switch (regra) {
    case "vespera": {
      const m = momentoDoJob(d)
      const levar = levarDaGravacao(d)
      return {
        videomaker: [
          `🎥 Amanhã${m?.hora ? `, ${m.hora}` : ""}: gravação em ${cliente(d)} (${d.codigo}).`,
          onde(d),
          levar && `Levar: ${levar}`,
          d.edicaoPor && EDICAO_NA_VESPERA[d.edicaoPor],
          d.linkEntrega && `Entrega depois da gravação:\n${d.linkEntrega}`,
        ].filter(Boolean).join("\n"),
      }
    }
    case "dia":
      // A colinha do kit, no WhatsApp do videomaker na manhã da gravação.
      return d.colinha ? { videomaker: d.colinha } : {}
    case "sem_material":
      return {
        videomaker: [`📁 Falta o material da gravação ${ref(d)}.`, d.linkEntrega && `Entregue pelo link:\n${d.linkEntrega}`].filter(Boolean).join("\n\n"),
        operacao: `📁 ${nome1(d)} ainda não mandou o material de ${ref(d)}.`,
      }
    case "material_travado": {
      const dia = momentoDoJob(d)?.dia
      return { gestao: `⚠️ Gravação travada: ${ref(d)} gravou${dia ? ` há ${diasEntre(dia, hoje)} dias` : ""} e o material não chegou.` }
    }
    case "sem_videomaker":
      return { gestao: `⚠️ Gravação sem videomaker: ${ref(d)}, ${quando(d)}.` }
    case "nota_parada":
      return { gestao: `⚠️ Nota parada: a nota de ${nome1(d)} (${ref(d)}) chegou há 5 dias e não foi cadastrada para pagamento.` }
  }
}

/**
 * A mudança de status que vira aviso de gravação. As outras não avisam ninguém
 * por aqui (a edição interna segue com os avisos do editor).
 */
export function eventoDaMudanca(de: string, para: string): EventoDaGravacao | null {
  if (para === "videomaker_aceitou" || (para === "captacao_agendada" && de === "videomaker_notificado")) return "confirmada"
  if (para === "videomaker_recusou") return "recusada"
  if (materialChegouAgora(de, para)) return "material"
  const antes = etapaDaGravacao({ statusInterno: de }), depois = etapaDaGravacao({ statusInterno: para })
  if (antes === "em_edicao" && depois === "para_enviar") return "pronta"
  if (depois === "concluido" && antes !== "concluido" && para !== "encerrado" && para !== "expirado") return "concluida"
  return null
}

/**
 * A nota de um videomaker que cobre várias gravações (Minhas notas fiscais):
 * um aviso só para a operação, com a lista, em vez de um por gravação.
 */
export function mensagemDaNotaEmLote(videomaker: string, gravacoes: string[], linkNota?: string | null): Mensagens {
  return {
    operacao: comLinks(`🧾 A nota de ${videomaker} chegou para ${gravacoes.length} gravações: ${gravacoes.join(", ")}.\n\nCadastre para pagamento e marque no NuFlow.`, linksDaNota({ codigo: "", titulo: "", statusInterno: "", linkNota })),
    videomaker: `✅ Recebemos a sua nota fiscal de ${gravacoes.length} gravações: ${gravacoes.join(", ")}.\n\nAvisamos aqui quando ela for cadastrada para pagamento.`,
  }
}
