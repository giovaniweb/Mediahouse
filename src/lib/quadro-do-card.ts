// Em que quadro um card do audiovisual mora: Jobs ou Demandas. Regra única,
// lida pelos dois quadros e pelo detalhe (07/10/2026).
//
// O pedido do Giovani: "tudo que for card de gravação externa de videomaker vai
// para Job". Job é entrega externa — captação feita por videomaker de fora
// (lib/transferir-para-demandas.ts já dizia isso). Então:
//
//   videomaker escalado, contrato EXTERNO  → Jobs
//   videomaker escalado, contrato INTERNO  → Demandas
//   sem videomaker ainda                   → a marca de cobertura decide
//                                            (tipoVideo = cobertura_evento OU
//                                            departamento = eventos)
//
// O furo que isto fecha: o quadro de Jobs buscava só pelo tipo, e o de Demandas
// escondia tudo com departamento = eventos. Card marcado só pelo departamento
// não aparecia em nenhum dos dois. Agora um é o complemento exato do outro.
//
// O contrato é o da empresa com o profissional (videomaker_organizacao), com o
// do cadastro global como reserva; contrato que não seja "interno" conta como
// externo (o padrão do cadastro é "externo"). Nada é gravado: a regra é só de
// leitura, e nenhum dado de produção muda.
//
// Sem import de runtime do Prisma: este módulo vai para o navegador. A mesma
// regra em forma de consulta está em quadro-do-card-server.ts.
import { DEPARTAMENTO_AUDIOVISUAL, TIPO_NEUTRO, conversaoDeFluxo, ehSolicitacaoDeCobertura } from "./job-fase"

export type QuadroDoCard = "jobs" | "demandas"

export const CONTRATO_INTERNO = "interno"

export function quadroDoCard(card: {
  tipoVideo?: string | null
  departamento?: string | null
  videomakerId?: string | null
  /** Contrato EFETIVO do videomaker escalado nesta empresa. */
  contratoVideomaker?: string | null
  /**
   * O card chegou por espelho AUTOMÁTICO (o videomaker da dona trabalha por
   * esta empresa). É sempre Gravação Externa aqui, seja qual for o contrato.
   */
  espelhoAutomatico?: boolean
}): QuadroDoCard {
  if (card.espelhoAutomatico) return "jobs"
  if (card.videomakerId) return card.contratoVideomaker === CONTRATO_INTERNO ? "demandas" : "jobs"
  return ehSolicitacaoDeCobertura(card) ? "jobs" : "demandas"
}

/** O contrato que vale: o da empresa; sem vínculo, o do cadastro global. */
export function contratoEfetivo(vinculoDaEmpresa: string | null | undefined, global: string | null | undefined): string | null {
  return vinculoDaEmpresa ?? global ?? null
}

// ── TROCAR O CARD DE QUADRO (03/12/2026) ─────────────────────────────────────
//
// A conversão ("Converter em gravação externa", "Mover para Demandas") decidia
// sozinha, pela marca de cobertura, se o card já estava no destino. O quadro
// decide por quadroDoCard, que olha antes o videomaker escalado. As duas
// discordavam: um card de reels com videomaker EXTERNO aparece em Gravações
// Externas, mas para a conversão ele "já era Demanda" — a rota respondia
// sucesso (jaEstava) sem gravar nada, e o card não saía do lugar (VOP-26-0098).
//
// Agora a conversão parte de quadroDoCard e devolve exatamente o que precisa
// mudar para quadroDoCard dar o destino. tests/unit/quadro-do-card.spec.ts
// confere a paridade em todas as combinações.
//
// O que acontece com o videomaker:
//   → Demandas: o videomaker externo SAI do card (videomakerId = null). É ele
//     que põe o card em Gravações Externas; mantê-lo seria manter o card lá.
//     O editor fica. A marca de cobertura sai junto, se houver.
//   → Gravações Externas: só a marca de cobertura entra. Com videomaker
//     INTERNO escalado não converte: ele é quem mantém o card em Demandas, e
//     tirá-lo é decisão de quem escala (Editar), não efeito colateral.
// Espelho automático: o card é da outra empresa; quem troca de quadro é a dona.

export type CardParaQuadro = Parameters<typeof quadroDoCard>[0]

export type MudancaDeQuadro =
  | { tipo: "ja_esta" }
  | { tipo: "impossivel"; motivo: string }
  | { tipo: "mudar"; departamento: string; tipoVideo: string; soltaVideomaker: boolean }

export function mudancaDeQuadro(
  card: CardParaQuadro,
  destino: QuadroDoCard,
  preferido?: { tipoVideo?: string | null; departamento?: string | null }
): MudancaDeQuadro {
  if (quadroDoCard(card) === destino) return { tipo: "ja_esta" }
  if (card.espelhoAutomatico) {
    return { tipo: "impossivel", motivo: "Este card é de outra empresa. Quem troca o quadro é a empresa dona do card." }
  }

  if (destino === "demandas") {
    // Sem a marca, departamento e tipo ficam como estão; com ela, saem os dois.
    const marcado = ehSolicitacaoDeCobertura(card)
    const conv = marcado
      ? conversaoDeFluxo(card, "demanda", preferido) ?? conversaoDeFluxo(card, "demanda")!
      : null
    return {
      tipo: "mudar",
      departamento: conv?.departamento ?? card.departamento ?? DEPARTAMENTO_AUDIOVISUAL,
      tipoVideo: conv?.tipoVideo ?? card.tipoVideo ?? TIPO_NEUTRO,
      soltaVideomaker: !!card.videomakerId,
    }
  }

  // destino === "jobs". Com videomaker escalado e fora de Jobs, ele é interno.
  if (card.videomakerId) {
    return {
      tipo: "impossivel",
      motivo: "Há videomaker interno escalado neste card. Tire o videomaker (Editar) antes de converter em gravação externa.",
    }
  }
  // Sem videomaker e fora de Jobs, a marca de cobertura não está lá: a conversão sempre muda.
  const conv = conversaoDeFluxo(card, "job")!
  return { tipo: "mudar", ...conv, soltaVideomaker: false }
}
