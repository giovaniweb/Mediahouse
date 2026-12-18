import type { StatusInterno, StatusVisivel } from "@prisma/client"
import { dataCalendario, diasEntre, ehHoje, hojeEmSaoPaulo, prazoVencido } from "./datas"

// Mapeamento: StatusInterno → StatusVisivel (coluna kanban)
export const STATUS_PARA_COLUNA: Record<StatusInterno, StatusVisivel> = {
  pedido_criado:                   "entrada",
  aguardando_aprovacao_interna:    "entrada",
  aguardando_triagem:              "entrada",
  urgencia_pendente_aprovacao: "entrada",
  urgencia_aprovada:           "producao",
  planejamento:                "producao",
  videomaker_notificado:       "producao",
  videomaker_aceitou:          "producao",
  videomaker_recusou:          "producao",
  captacao_agendada:           "producao",
  captacao_realizada:          "producao",
  brutos_enviados:             "producao",
  editor_atribuido:            "edicao",
  fila_edicao:                 "edicao",
  editando:                    "edicao",
  edicao_finalizada:           "aprovacao",
  revisao_pendente:            "aprovacao",
  // Ajuste pedido volta para a Edição (Giovani, 16/12/2026): a peça está de
  // novo com quem a faz, e é lá que o quadro precisa mostrá-la. Até aqui ela
  // ficava parada em Aprovação e alguém arrastava à mão. O Growth (lib/
  // growth-kanban.ts) e as gravações já a tratavam como "fazendo"/"em edição".
  ajuste_solicitado:           "edicao",
  impedimento:                 "aprovacao",
  aprovado:                    "para_postar",
  postagem_pendente:           "para_postar",
  postado:                     "finalizado",
  entregue_cliente:            "finalizado",
  contagem_15_dias_iniciada:   "finalizado",
  lembrete_15_dias_enviado:    "finalizado",
  expirado:                    "finalizado",
  encerrado:                   "finalizado",
}

export const COLUNAS_LABEL: Record<StatusVisivel, string> = {
  entrada:     "Entrada",
  producao:    "Produção",
  edicao:      "Edição",
  aprovacao:   "Aprovação",
  para_postar: "Para Postar",
  finalizado:  "Finalizado",
}

export const COLUNAS_ORDER: StatusVisivel[] = [
  "entrada",
  "producao",
  "edicao",
  "aprovacao",
  "para_postar",
  "finalizado",
]

// Status internos disponíveis para transição manual por coluna
export const TRANSICOES_VALIDAS: Partial<Record<StatusInterno, StatusInterno[]>> = {
  pedido_criado:               ["aguardando_triagem", "planejamento", "urgencia_pendente_aprovacao"],
  aguardando_triagem:          ["planejamento", "urgencia_pendente_aprovacao"],
  urgencia_pendente_aprovacao: ["urgencia_aprovada", "planejamento", "encerrado"],
  urgencia_aprovada:           ["planejamento"],
  planejamento:                ["videomaker_notificado", "editor_atribuido"],
  videomaker_notificado:       ["videomaker_aceitou", "videomaker_recusou", "captacao_agendada"],
  // `captacao_realizada` entrou em 07/09/2026: o início da captação virou EVENTO
  // de histórico (EVENTO_CAPTACAO_INICIADA abaixo), não status, então o caminho
  // normal do videomaker é aceitar e depois fechar a captação — sem passar por
  // `captacao_agendada`, que é agendamento e nunca foi usado em produção.
  // Sem esta aresta, toda finalização de captação registrava
  // `sequencia_fora_da_matriz` no log da guarda, num caminho que é o esperado.
  videomaker_aceitou:          ["captacao_agendada", "captacao_realizada"],
  videomaker_recusou:          ["videomaker_notificado"],
  captacao_agendada:           ["captacao_realizada"],
  // `aprovado` direto (28/10/2026): o material que o videomaker entrega já
  // editado vai de "Gravado" para "Para enviar ao cliente", sem nossa edição.
  captacao_realizada:          ["brutos_enviados", "aprovado"],
  brutos_enviados:             ["editor_atribuido", "fila_edicao", "aprovado"],
  editor_atribuido:            ["fila_edicao", "editando"],
  fila_edicao:                 ["editando"],
  editando:                    ["edicao_finalizada", "impedimento"],
  edicao_finalizada:           ["revisao_pendente"],
  revisao_pendente:            ["aprovado", "ajuste_solicitado", "impedimento"],
  ajuste_solicitado:           ["editando", "impedimento"],
  impedimento:                 ["editando", "revisao_pendente", "encerrado"],
  aprovado:                    ["postagem_pendente"],
  postagem_pendente:           ["postado"],
  postado:                     ["entregue_cliente"],
  entregue_cliente:            ["contagem_15_dias_iniciada"],
  contagem_15_dias_iniciada:   ["lembrete_15_dias_enviado", "expirado"],
  lembrete_15_dias_enviado:    ["expirado"],
  expirado:                    ["encerrado"],
  encerrado:                   [],
}

// ── Atraso ──────────────────────────────────────────────────────────────────
// Colunas onde o prazo não conta mais: a bola está com o cliente (aprovação) ou
// com quem posta, não com quem produz — marcar como atraso puniria o executor
// por espera alheia — e "finalizado", porque uma demanda já entregue não é algo
// a resolver hoje (era o critério que o contador do dashboard já usava, e sem
// ele o card pulsava vermelho na coluna Concluído).
export const STATUS_PRAZO_PAUSADO = ["aprovacao", "para_postar", "finalizado"]

// ── Produção concluída ──────────────────────────────────────────────────────
// Aprovado pelo cliente = produção concluída (Giovani, 10/12/2026): "Quando o
// cliente aprova o vídeo, ele já tem que sair da nossa responsabilidade. Aí
// pode ficar ali para postar, o tanto que for, mas já deu como concluído."
//
// A partir de Para Postar o card é da postagem (ou da gestão, que envia ao
// cliente, nas gravações externas), não de quem produz. A data é
// `producaoConcluidaEm`, gravada por gatilho no banco quando o card entra
// nestas colunas e limpa quando volta para a produção (migration
// 20261210000000_producao_concluida).
export const COLUNAS_PRODUCAO_CONCLUIDA: StatusVisivel[] = ["para_postar", "finalizado"]

/** O card já saiu da produção: aprovado, para postar ou concluído. */
export function producaoConcluida(d: { statusVisivel?: string | null }): boolean {
  return (COLUNAS_PRODUCAO_CONCLUIDA as string[]).includes(d.statusVisivel ?? "")
}

/** Filtro Prisma da produção em aberto — o que ainda pesa para quem produz. */
export const PRODUCAO_EM_ABERTO = { statusVisivel: { notIn: COLUNAS_PRODUCAO_CONCLUIDA } }

/**
 * Regra única de atraso — usada pelo card e pela ordenação do kanban.
 *
 * Comparação por DIA, não por instante. O prazo é gravado como meia-noite UTC,
 * então `new Date(prazo) < new Date()` dizia "atrasada" às 6h da manhã do
 * próprio dia de entrega. Quem vence hoje tem o dia inteiro.
 */
export function estaAtrasada(d: { dataLimite?: string | Date | null; statusVisivel?: string | null }): boolean {
  if (!d.dataLimite) return false
  if (STATUS_PRAZO_PAUSADO.includes(d.statusVisivel ?? "")) return false
  return prazoVencido(d.dataLimite)
}

/** Vence exatamente hoje — ainda no prazo, mas é o último dia. */
export function venceHoje(d: { dataLimite?: string | Date | null; statusVisivel?: string | null }): boolean {
  if (!d.dataLimite) return false
  if (STATUS_PRAZO_PAUSADO.includes(d.statusVisivel ?? "")) return false
  return ehHoje(d.dataLimite)
}

/**
 * Dias inteiros de atraso, ou null quando o número não é confiável. O banco tem
 * datas corrompidas (ano 0001, ano 0026) que renderizariam "atrasada há 700 mil
 * dias" — nesses casos o chamador mostra só "Atrasada".
 */
export function diasDeAtraso(d: { dataLimite?: string | Date | null; statusVisivel?: string | null }): number | null {
  if (!estaAtrasada(d)) return null
  const prazo = dataCalendario(d.dataLimite!)
  if (!prazo) return null
  const dias = diasEntre(prazo, hojeEmSaoPaulo())
  return dias > 0 && dias < 3650 ? dias : null
}

// ── Eventos do histórico que não são status ─────────────────────────────────
// HistoricoStatus.statusNovo é String, então dá para marcar o TIPO do evento sem
// migração. Estes valores nunca colidem com um status real. Ficam aqui, e não em
// lib/historico.ts, porque a tela também precisa deles — e aquele módulo importa
// Prisma, que não pode ir para o bundle do navegador.
export const EVENTO_EDICAO = "edicao_campos"
export const EVENTO_RESPONSAVEL = "responsavel_alterado"
// Espelhamento cross-tenant. Ficam no MESMO eixo dos outros eventos porque a
// pergunta que a timeline responde é uma só — o que aconteceu com este card —, e
// terceirizar a execução é das coisas mais relevantes que acontecem com ele.
export const EVENTO_ESPELHO_CONCEDIDO = "espelho_concedido"
export const EVENTO_ESPELHO_REVOGADO = "espelho_revogado"

// Início real da captação (§14 do Job Workflow).
//
// Fica aqui, junto dos outros marcadores, pelo mesmo motivo: `statusNovo` é
// String, então dá para registrar um FATO que não é etapa sem migração — e o
// `createdAt` da linha É o `capture_started_at` que a especificação pede.
//
// Por que não virou status: começar a gravar não muda de quem é a bola nem em
// que coluna o card está. O §14 pede timestamp e evento, não transição. E os
// dois estados que existiam (`captacao_agendada`, `captacao_realizada`) nunca
// foram usados uma vez sequer em 2.242 linhas de histórico — apontar "Iniciar
// captação" para `captacao_agendada` daria ao verbo "agendar" o sentido de
// "começar", que é falso.
//
// O FIM da captação continua sendo `captacao_realizada`: esse é um status de
// verdade, com o significado certo, e o `createdAt` do histórico dele é o
// `capture_finished_at`.
export const EVENTO_CAPTACAO_INICIADA = "captacao_iniciada"

// Cutflow (30/09/2026): o plugin do Premiere puxou o card da fila para editar.
// É fato, não etapa — a mudança de status para `editando` segue o caminho
// normal de transição. O `createdAt` desta linha é quando a edição começou.
export const EVENTO_CUTFLOW_PUXADO = "cutflow_puxado"

// Nota do videomaker de gravação externa: cadastrada para pagamento (até 12/11/2026, "enviada para compras") e
// paga. Fato do card, não etapa — a etapa do vídeo não muda por isso.
export const EVENTO_NOTA = "nota_videomaker"

// Convite do videomaker (11/11/2026): reenviado (link novo) ou o videomaker
// avisado de que a data ou o local mudaram. Fato do card, não etapa.
export const EVENTO_CONVITE = "convite_videomaker"

// "Enviar para um WhatsApp" (11/11/2026): o link de entrega (/d/<token>) ou o
// de aprovação (/aprovar/<token>) mandado a um número digitado na hora. A
// observação diz para quem e por quem.
export const EVENTO_WHATSAPP_MANUAL = "whatsapp_manual"

/**
 * Os eventos do histórico que se descrevem pela observação, não por um rótulo
 * de etapa. A tela de Demandas (não cobertura) mostra a observação deles; sem
 * isto, o envio pelo WhatsApp aparecia como "whatsapp_manual" (11/11/2026).
 */
export const EVENTOS_DESCRITOS_PELA_OBSERVACAO = [EVENTO_EDICAO, EVENTO_RESPONSAVEL, EVENTO_CONVITE, EVENTO_WHATSAPP_MANUAL, EVENTO_NOTA]
export function eventoDescritoPelaObservacao(statusNovo: string): boolean {
  return EVENTOS_DESCRITOS_PELA_OBSERVACAO.includes(statusNovo)
}
