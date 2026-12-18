// Resumo da semana para a diretoria (Giovani, 16/12/2026): "uma homepage com um
// resumo do que foi entregue durante a semana. Uma ficha para o Growth e outra
// para o Audiovisual."
//
// Este módulo só MONTA a ficha. As regras de contagem são as que já existem:
//  - entregues e criadas: metricasOperacionais/carregarConcluidas
//    (lib/metricas-*.ts), com o recorte da semana. Quando a regra de "entregue"
//    mudar lá (o "Entregue, aguardando aprovação" está a caminho), a ficha
//    acompanha sem mexer aqui;
//  - colunas: STATUS_PARA_COLUNA (Audiovisual) e growthColunaDe (Growth);
//  - abertas e atrasadas do Growth: painelGrowth, o mesmo do dashboard;
//  - atraso do Audiovisual: estaAtrasada, a regra do card;
//  - gravações externas: whereDoQuadro("jobs"), o mesmo do quadro, e o dia pela
//    momentoDoJob, o mesmo da ficha do Job.
// O que é novo aqui — andar de coluna, pedir ajuste, esperar o cliente — conta
// pelo histórico, que é onde esses fatos moram.
import type { Prisma, StatusInterno, StatusVisivel } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { comOrg } from "@/lib/org-contexto"
import { recorteMetricas, faixaMetricas } from "@/lib/metricas-recorte"
import { carregarConcluidas, metricasOperacionais } from "@/lib/metricas-operacionais"
import { COLUNAS_LABEL, COLUNAS_ORDER, STATUS_PARA_COLUNA, estaAtrasada } from "@/lib/status"
import { growthColunaDe } from "@/lib/growth-kanban"
import { painelGrowth } from "@/lib/dashboard-departamento"
import { whereDoQuadro } from "@/lib/quadro-do-card-server"
import { momentoDoJob, rotuloDoMomento } from "@/lib/ficha-do-job"
import { etapaDaGravacao } from "@/lib/etapas-da-gravacao"
import { hojeEmSaoPaulo, somarDias } from "@/lib/datas"
import { diasDesde, semanaAntes, semanaAtual, type Semana } from "@/lib/semana"

export type AreaDoResumo = "audiovisual" | "growth"

export type ItemDoResumoSemanal = { id: string; codigo: string; titulo: string; detalhe: string | null; href: string }

export type FichaDaSemana = {
  area: AreaDoResumo
  semana: Semana
  /** A semana é a de agora: as "próximas" gravações só fazem sentido aqui. */
  emCurso: boolean
  entregues: { total: number; anterior: number; videos: number }
  movimento: { criadas: number; andaram: number; ajustes: number }
  abertas: { total: number; colunas: { id: string; label: string; demandas: number }[] }
  atrasadas: number
  aguardandoCliente: { total: number; mediaDias: number | null; maisAntigos: (ItemDoResumoSemanal & { dias: number })[] }
  gravacoes: { feitas: number; proximas: number | null; lista: (ItemDoResumoSemanal & { feita: boolean })[] } | null
  listaEntregues: ItemDoResumoSemanal[]
  /** Do dia 1 do mês (e de 1º de janeiro) até o fim da semana. Abertas é foto de agora: fica uma vez só. */
  acumulado: { mes: Acumulado; ano: Acumulado }
  geradoEm: string
}

export type Acumulado = { de: string; ate: string; entregues: number; criadas: number }

/** O mês e o ano da semana, contados até o domingo dela (o mês é o do domingo). */
export function periodosAcumulados(semana: Semana): { mes: Semana; ano: Semana } {
  return { mes: { de: `${semana.ate.slice(0, 7)}-01`, ate: semana.ate }, ano: { de: `${semana.ate.slice(0, 4)}-01-01`, ate: semana.ate } }
}

/** Quantos itens as listas curtas mostram. */
const NA_LISTA = 8

/** Cancelado ou vencido não é trabalho em aberto, em coluna nenhuma. */
const FORA: StatusInterno[] = ["encerrado", "expirado"]

/** Esperando o ok de quem pediu: a coluna Aprovação menos ajuste e impedimento. */
const ESPERANDO_CLIENTE: StatusInterno[] = ["edicao_finalizada", "revisao_pendente"]

const colunaDe = (area: AreaDoResumo, status: string | null): string | null => {
  if (!status || !(status in STATUS_PARA_COLUNA)) return null // evento do histórico, não etapa
  return area === "growth" ? growthColunaDe(status) : STATUS_PARA_COLUNA[status as StatusInterno]
}

const areaDoBanco = (area: AreaDoResumo) => (area === "growth" ? "design" : "audiovisual") as "design" | "audiovisual"

const hrefDoCard = (id: string) => `/demandas/${id}`

const nomes = (...ns: (string | null | undefined)[]) => [...new Set(ns.filter((n): n is string => !!n?.trim()))].join(" · ") || null

/**
 * Desde quando o card espera o cliente: a última entrada na espera vinda de fora
 * dela. Sem histórico que diga, a última atualização do card.
 */
export function inicioDaEspera(historicos: { statusAnterior: string | null; statusNovo: string; createdAt: Date }[], atualizadoEm: Date): Date {
  // Do mais recente para o mais antigo.
  const espera = ESPERANDO_CLIENTE as string[]
  let inicio: Date | null = null
  for (const h of historicos) {
    if (!espera.includes(h.statusNovo)) continue
    inicio = h.createdAt
    if (!espera.includes(h.statusAnterior ?? "")) break
  }
  return inicio ?? atualizadoEm
}

/** Cards distintos que mudaram de coluna e que pediram ajuste, numa lista de histórico. */
export function contarMovimento(area: AreaDoResumo, historicos: { demandaId: string; statusAnterior: string | null; statusNovo: string }[]) {
  const andaram = new Set<string>(), ajustes = new Set<string>()
  for (const h of historicos) {
    if (h.statusNovo === "ajuste_solicitado") ajustes.add(h.demandaId)
    const de = colunaDe(area, h.statusAnterior), para = colunaDe(area, h.statusNovo)
    if (de && para && de !== para) andaram.add(h.demandaId)
  }
  return { andaram: andaram.size, ajustes: ajustes.size }
}

export async function fichaDaSemana(organizacaoId: string, area: AreaDoResumo, semana: Semana, agora: Date = new Date()): Promise<FichaDaSemana> {
  const recorte = (s: Semana) => recorteMetricas(new URLSearchParams({ area, de: s.de, ate: s.ate }), agora)
  const atual = recorte(semana)
  const faixa = faixaMetricas(atual)
  const banco = areaDoBanco(area)
  const hoje = hojeEmSaoPaulo(agora)
  const emCurso = semana.de === semanaAtual(agora).de
  const limiteProximas = somarDias(hoje, 7)
  const meiaNoiteUtc = (dia: string) => new Date(`${dia}T00:00:00Z`)
  const janelaJobs = { gte: meiaNoiteUtc(somarDias(semana.de, -1)), lt: meiaNoiteUtc(somarDias(emCurso && limiteProximas > semana.ate ? limiteProximas : semana.ate, 2)) }

  // As métricas abrem o próprio contexto da empresa.
  const periodos = periodosAcumulados(semana)
  const [operacional, anterior, concluidas, doMes, doAno] = await Promise.all([
    metricasOperacionais(organizacaoId, atual),
    metricasOperacionais(organizacaoId, recorte(semanaAntes(semana))),
    carregarConcluidas(organizacaoId, atual),
    metricasOperacionais(organizacaoId, recorte(periodos.mes)),
    metricasOperacionais(organizacaoId, recorte(periodos.ano)),
  ])
  const acumulado = {
    mes: { ...periodos.mes, entregues: doMes.concluidas, criadas: doMes.criadas },
    ano: { ...periodos.ano, entregues: doAno.concluidas, criadas: doAno.criadas },
  }
  const growth = area === "growth" ? await painelGrowth(organizacaoId) : null

  return comOrg(organizacaoId, async () => {
    const daArea: Prisma.DemandaWhereInput = { organizacaoId, area: banco }

    const [historicos, abertasAv, esperando, detalhes, jobs] = await Promise.all([
      prisma.historicoStatus.findMany({
        where: { createdAt: faixa, statusNovo: { in: Object.keys(STATUS_PARA_COLUNA) }, demanda: daArea },
        select: { demandaId: true, statusAnterior: true, statusNovo: true },
      }),
      area === "audiovisual"
        ? prisma.demanda.findMany({
            where: { ...daArea, statusVisivel: { not: "finalizado" }, statusInterno: { notIn: FORA } },
            select: { statusVisivel: true, dataLimite: true },
          })
        : Promise.resolve(null),
      prisma.demanda.findMany({
        where: { ...daArea, statusInterno: { in: ESPERANDO_CLIENTE } },
        select: {
          id: true, codigo: true, titulo: true, updatedAt: true,
          historicos: { where: { statusNovo: { in: ESPERANDO_CLIENTE } }, orderBy: { createdAt: "desc" }, take: 10, select: { statusAnterior: true, statusNovo: true, createdAt: true } },
        },
      }),
      prisma.demanda.findMany({
        where: { id: { in: concluidas.slice(0, NA_LISTA).map((d) => d.id) } },
        select: {
          id: true, codigo: true, titulo: true,
          videomaker: { select: { nome: true } }, editor: { select: { nome: true } },
          responsavel: { select: { nome: true } }, designer: { select: { nome: true } },
          responsaveis: { select: { usuario: { select: { nome: true } } } },
        },
      }),
      area === "audiovisual"
        ? prisma.demanda.findMany({
            where: {
              ...daArea, statusInterno: { notIn: FORA },
              AND: [
                whereDoQuadro("jobs", organizacaoId),
                // Folga de um dia de cada lado: o dia certo sai da momentoDoJob.
                { OR: [{ dataCaptacao: janelaJobs }, { dataCaptacao: null, dataEvento: janelaJobs }] },
              ],
            },
            select: { id: true, codigo: true, titulo: true, statusInterno: true, dataCaptacao: true, dataEvento: true, videomaker: { select: { nome: true } } },
          })
        : Promise.resolve(null),
    ])

    // ── Abertas agora, por coluna ──
    let abertas: FichaDaSemana["abertas"], atrasadas: number
    if (growth) {
      abertas = { total: growth.ativas, colunas: growth.colunas }
      atrasadas = growth.atrasadas
    } else {
      const lista = abertasAv ?? []
      abertas = {
        total: lista.length,
        colunas: COLUNAS_ORDER.filter((c) => c !== "finalizado").map((c: StatusVisivel) => ({
          id: c, label: COLUNAS_LABEL[c], demandas: lista.filter((d) => d.statusVisivel === c).length,
        })),
      }
      atrasadas = lista.filter(estaAtrasada).length
    }

    // ── Esperando o cliente, e há quanto tempo ──
    const espera = esperando
      .map((d) => ({ id: d.id, codigo: d.codigo, titulo: d.titulo, href: hrefDoCard(d.id), dias: Math.max(0, diasDesde(inicioDaEspera(d.historicos, d.updatedAt), agora)) }))
      .sort((a, b) => b.dias - a.dias || a.codigo.localeCompare(b.codigo))
    const aguardandoCliente = {
      total: espera.length,
      mediaDias: espera.length ? Math.round(espera.reduce((n, e) => n + e.dias, 0) / espera.length * 10) / 10 : null,
      maisAntigos: espera.slice(0, 5).map((e) => ({ ...e, detalhe: `há ${e.dias} ${e.dias === 1 ? "dia" : "dias"}` })),
    }

    // ── Entregues, na ordem da aprovação ──
    const porId = new Map(detalhes.map((d) => [d.id, d]))
    const listaEntregues = concluidas.slice(0, NA_LISTA).flatMap((c) => {
      const d = porId.get(c.id)
      if (!d) return []
      const quem = area === "growth"
        ? nomes(d.responsavel?.nome, ...d.responsaveis.map((r) => r.usuario.nome), d.designer?.nome)
        : nomes(d.videomaker?.nome, d.editor?.nome)
      return [{ id: d.id, codigo: d.codigo, titulo: d.titulo, detalhe: quem, href: hrefDoCard(d.id) }]
    })

    // ── Gravações externas da semana ──
    let gravacoes: FichaDaSemana["gravacoes"] = null
    if (jobs) {
      const comDia = jobs.flatMap((j) => {
        const m = momentoDoJob(j)
        if (!m) return []
        // Feita: o dia passou, ou a gravação já saiu do agendamento.
        const agendada = ["a_agendar", "agendado"].includes(etapaDaGravacao(j))
        const feita = m.dia < hoje || (!agendada && m.dia <= hoje)
        return [{ j, m, feita }]
      })
      const feitas = comDia.filter((x) => x.feita && x.m.dia >= semana.de && x.m.dia <= semana.ate)
      const proximas = emCurso ? comDia.filter((x) => !x.feita && x.m.dia >= hoje && x.m.dia <= limiteProximas) : []
      gravacoes = {
        feitas: feitas.length,
        proximas: emCurso ? proximas.length : null,
        lista: [...proximas, ...feitas]
          .sort((a, b) => (a.m.dia + (a.m.hora ?? "")).localeCompare(b.m.dia + (b.m.hora ?? "")))
          .slice(0, NA_LISTA)
          .map(({ j, m, feita }) => ({
            id: j.id, codigo: j.codigo, titulo: j.titulo, feita, href: `/jobs/${j.id}`,
            detalhe: nomes(rotuloDoMomento(m), j.videomaker?.nome),
          })),
      }
    }

    return {
      area, semana, emCurso,
      entregues: { total: operacional.concluidas, anterior: anterior.concluidas, videos: operacional.entregaveis },
      movimento: { criadas: operacional.criadas, ...contarMovimento(area, historicos) },
      abertas, atrasadas, aguardandoCliente, gravacoes, listaEntregues, acumulado,
      geradoEm: agora.toISOString(),
    }
  })
}
