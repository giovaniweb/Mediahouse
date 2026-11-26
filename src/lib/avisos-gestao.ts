// Avisos à gestão (admin e gestor), versão enxuta — pedido do Giovani em
// 26/11/2026: "quer tudo bem enxuto". Em 14 dias de produção (12–26/11) a
// gestão recebeu ~1.200 WhatsApp, sendo 509 da mudança de etapa no quadro:
// "videomaker aceitou", "brutos chegaram", "editado", "aprovado", "Fulano
// começou a trabalhar"... Tudo isso já aparece no quadro e no resumo do fim do
// dia ("Andou hoje"). No WhatsApp, na hora, fica só o que pede uma ação dela.

/**
 * Etapas do quadro em que a gestão ainda é avisada na hora pelo WhatsApp: as
 * que travam o card e só ela destrava. O resto vai para o resumo do fim do dia.
 */
export const ETAPAS_QUE_PEDEM_A_GESTAO: ReadonlySet<string> = new Set([
  "videomaker_recusou", // precisa escalar outro profissional
  "impedimento",        // o card travou
])

/**
 * "Aguardando aprovação" sem link de aprovação também pede a gestão: quem pediu
 * não é avisado (não há o que abrir), então alguém precisa gerar o link ou
 * aprovar por dentro — sem este aviso o card ficaria parado sem ninguém saber.
 * Sem `linkAprovacao` informado (quem só quer saber se busca a gestão), conta
 * como "pode precisar".
 */
export function gestaoAvisadaNaHora(statusNovo: string, linkAprovacao?: string | null): boolean {
  if (statusNovo === "revisao_pendente") return !linkAprovacao
  return ETAPAS_QUE_PEDEM_A_GESTAO.has(statusNovo)
}

/**
 * O resumo semanal de cada área vai só a quem é da área: antes todo gestor
 * recebia o do Audiovisual e o do Growth. Sem área marcada, recebe os dois,
 * como antes — ninguém deixa de saber por falta de cadastro.
 */
export function recebeSemanalDaArea(areas: readonly string[] | null | undefined, area: "audiovisual" | "design"): boolean {
  if (!areas?.length) return true
  return areas.includes(area === "design" ? "growth" : "audiovisual")
}
