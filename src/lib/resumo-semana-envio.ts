// Relatório de sexta (Giovani, 16/12/2026): "toda sexta-feira, às 17h no horário
// de São Paulo, o sistema gera esse resumo como imagem e manda para os gestores".
// Ajuste do mesmo dia: "Do Audiovisual, manda para mim. Do Growth, manda para o
// Thalisson" — cada um recebe só a ficha do seu departamento.
//
// - Só com o módulo "resumo" ligado na empresa (desligado por padrão).
// - Quem recebe: os destinatários que a gestão escolheu por departamento
//   (resumo_semanal_destinatarios). Sem escolha para o departamento, os admin e
//   gestores ativos que atuam nele (ou que não marcaram área).
// - Entra na fila de saída como qualquer aviso (criarSaida: telefone de pessoa
//   da empresa, categoria "resumos" — quem desligou os resumos não recebe). A
//   imagem é desenhada na hora de mandar (whatsapp-outbox, pelo prefixo da chave).
// - Uma saída por departamento, semana e pessoa: rodar de novo não duplica.
import type { AreaAtuacao } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { comOrg } from "@/lib/org-contexto"
import { moduloAtivo } from "@/lib/modulos-org"
import { criarSaida } from "@/lib/whatsapp-outbox"
import { telefoneCompleto } from "@/lib/whatsapp-identidade"
import { dataEmSaoPaulo } from "@/lib/datas"
import { fichaDaSemana, type AreaDoResumo, type FichaDaSemana } from "@/lib/resumo-semana"
import { chaveDoResumo, legendaDoRelatorio } from "@/lib/resumo-semana-texto"
import { semanaAtual, semanaDoDia } from "@/lib/semana"

export const AREAS_DO_RESUMO: AreaDoResumo[] = ["audiovisual", "growth"]

export type DestinatarioDoResumo = { usuarioId: string; nome: string; temTelefone: boolean }

const linkDoResumo = () => `${(process.env.NEXTAUTH_URL ?? "https://nuflow.space").trim().replace(/\/$/, "")}/resumo-semana`

/** Sexta-feira no calendário de São Paulo. */
export const ehSextaEmSaoPaulo = (agora: Date) => new Date(`${dataEmSaoPaulo(agora)}T12:00:00Z`).getUTCDay() === 5

/**
 * Quem recebe a ficha do departamento, e se é a escolha da gestão ou o padrão.
 * Chamar dentro do comOrg da empresa.
 */
export async function destinatariosDoResumo(org: string, area: AreaDoResumo): Promise<{ escolhidos: boolean; pessoas: DestinatarioDoResumo[] }> {
  const ativoNaEmpresa = { status: "ativo" as const, organizacoes: { some: { organizacaoId: org } } }
  const linhas = await prisma.resumoSemanalDestinatario.findMany({
    where: { organizacaoId: org, area, usuario: ativoNaEmpresa },
    select: { usuario: { select: { id: true, nome: true, telefone: true } } },
    orderBy: { createdAt: "asc" },
  })
  if (linhas.length) {
    return { escolhidos: true, pessoas: linhas.map(({ usuario: u }) => ({ usuarioId: u.id, nome: u.nome, temTelefone: !!telefoneCompleto(u.telefone) })) }
  }
  const vinculos = await prisma.usuarioOrganizacao.findMany({
    where: {
      organizacaoId: org, papel: { in: ["admin", "gestor"] }, usuario: { status: "ativo" },
      OR: [{ areas: { isEmpty: true } }, { areas: { has: area as AreaAtuacao } }],
    },
    select: { usuario: { select: { id: true, nome: true, telefone: true } } },
    orderBy: { usuario: { nome: "asc" } },
  })
  return { escolhidos: false, pessoas: vinculos.map(({ usuario: u }) => ({ usuarioId: u.id, nome: u.nome, temTelefone: !!telefoneCompleto(u.telefone) })) }
}

export type ResultadoRelatorio =
  | { ligado: false }
  | { ligado: true; semana: string; enfileirados: number; semTelefone: number; jaEnviados: number; recusados: number }

/**
 * Monta e enfileira o relatório da semana em curso. Chamar fora de transação;
 * abre o contexto da empresa. A conferência de "é sexta" fica com quem chama.
 */
export async function relatorioDaSemana(org: string, agora = new Date()): Promise<ResultadoRelatorio> {
  if (!(await comOrg(org, () => moduloAtivo(org, "resumo")))) return { ligado: false }
  const semana = semanaAtual(agora)
  const temGrowth = await comOrg(org, () => moduloAtivo(org, "growth"))
  const r = { ligado: true as const, semana: semana.de, enfileirados: 0, semTelefone: 0, jaEnviados: 0, recusados: 0 }
  for (const area of AREAS_DO_RESUMO) {
    if (area === "growth" && !temGrowth) continue
    const { pessoas } = await comOrg(org, () => destinatariosDoResumo(org, area))
    if (!pessoas.length) continue
    const ficha = await fichaDaSemana(org, area, semana, agora)
    const texto = legendaDoRelatorio(ficha, linkDoResumo())
    for (const p of pessoas) {
      const feito = await comOrg(org, () => prisma.$transaction(async (tx) => {
        const u = await tx.usuario.findUnique({ where: { id: p.usuarioId }, select: { telefone: true } })
        const telefone = telefoneCompleto(u?.telefone)
        if (!telefone) return "sem_telefone" as const
        const chave = chaveDoResumo(area, semana.de, p.usuarioId)
        if (await tx.saidaWhatsapp.count({ where: { organizacaoId: org, chave } })) return "ja" as const
        const s = await criarSaida(tx, {
          organizacaoId: org, origem: "manual", chave, referencia: p.usuarioId, telefone, texto,
          expiraEm: new Date(agora.getTime() + 4 * 3600_000), categoria: "resumos",
        }).catch(() => null)
        return s?.estado === "aguardando" ? "ok" as const : "recusado" as const
      }))
      if (feito === "ok") r.enfileirados++
      else if (feito === "sem_telefone") r.semTelefone++
      else if (feito === "ja") r.jaEnviados++
      else r.recusados++
    }
  }
  return r
}

/** Para a rota de cron (agente resumo-semana): só na sexta de São Paulo. */
export async function rodarRelatorioDeSexta(org: string, agora = new Date()): Promise<ResultadoRelatorio | { ligado: true; foraDoDia: true }> {
  if (!ehSextaEmSaoPaulo(agora)) return { ligado: true, foraDoDia: true }
  return relatorioDaSemana(org, agora)
}

/**
 * A ficha de uma saída já gravada, recalculada na hora de mandar (a fila guarda
 * só a legenda). A semana vem da chave; os números, de agora.
 */
export async function fichaDaSaida(org: string, area: AreaDoResumo, de: string): Promise<FichaDaSemana> {
  return fichaDaSemana(org, area, semanaDoDia(de))
}
