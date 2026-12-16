// A trava de área nunca esconde o que a própria pessoa pediu.
//
// Quem atua numa área só fica presa nela (areaTravadaDaPessoa, em
// lib/escopo-demanda.ts). Mas a trava valia também para os próprios pedidos: o
// Paulo, da Contourline, é do Growth e pede vídeos ao Audiovisual; os 23 que
// ele pediu (11 abertos em 16/12/2026) sumiam de todo quadro e lista dele, e o
// Alan, que editava um deles, não conseguia trazê-lo para ajustar o roteiro
// ("está disponível para ele, mas não para mim, que fiz a solicitação").
//
// A regra: o que a pessoa pediu fica fora da trava, em qualquer área. Os
// demais cards da outra área continuam fora, como antes: isto só devolve os
// próprios pedidos, não abre a área.
import type { Prisma } from "@prisma/client"

export type AreaDaDemanda = "audiovisual" | "design"

/**
 * O filtro de área de uma lista, ou `null` quando não há filtro de área.
 *
 * - `travada`: a área em que a pessoa fica presa (null = nenhuma).
 * - `pedida`: a área que a tela pediu (`?area=`), se pediu.
 *
 * Sem trava, vale o que a tela pediu. Com trava:
 * - a tela não pediu área: a área dela OU o que ela pediu;
 * - pediu a área dela: só essa área, como antes;
 * - pediu a outra: só os cards dessa área que ela mesma pediu.
 */
export function filtroDeArea(
  travada: AreaDaDemanda | null,
  pedida: string | null | undefined,
  usuarioId: string
): Prisma.DemandaWhereInput | null {
  if (!travada) return pedida ? { area: pedida as AreaDaDemanda } : null
  if (!pedida) return { OR: [{ area: travada }, { solicitanteId: usuarioId }] }
  if (pedida === travada) return { area: travada }
  return { area: pedida as AreaDaDemanda, solicitanteId: usuarioId }
}
