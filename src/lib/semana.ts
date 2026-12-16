// A semana do resumo (16/12/2026): de segunda a domingo, no fuso de São Paulo.
//
// Tudo em dias de calendário ("AAAA-MM-DD"), sem passar pelo relógio do
// processo: a Vercel roda em UTC, e às 21h de domingo em Brasília já é segunda
// em UTC. A virada é a meia-noite de São Paulo, que lib/metricas-recorte.ts
// resolve quando o recorte vira instante.
//
// Sem import de runtime do servidor: a tela usa o seletor e os rótulos.
import { hojeEmSaoPaulo, somarDias } from "@/lib/datas"

export type Semana = {
  /** Segunda-feira, "AAAA-MM-DD". */
  de: string
  /** Domingo, "AAAA-MM-DD". */
  ate: string
}

const DIA = /^20\d{2}-\d{2}-\d{2}$/

function diaValido(s: string): boolean {
  if (!DIA.test(s)) return false
  const [a, m, d] = s.split("-").map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** 0 = segunda … 6 = domingo. */
function posicaoNaSemana(dia: string): number {
  const [a, m, d] = dia.split("-").map(Number)
  return (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7
}

/** A semana (segunda a domingo) que contém este dia. */
export function semanaDoDia(dia: string): Semana {
  const de = somarDias(dia, -posicaoNaSemana(dia))
  return { de, ate: somarDias(de, 6) }
}

/** A semana de agora, em São Paulo. */
export function semanaAtual(agora: Date = new Date()): Semana {
  return semanaDoDia(hojeEmSaoPaulo(agora))
}

/** A semana N semanas antes (N negativo anda para a frente). */
export function semanaAntes(s: Semana, n = 1): Semana {
  return semanaDoDia(somarDias(s.de, -7 * n))
}

/**
 * Lê o `?semana=` da URL: qualquer dia vale e vira a semana dele; vazio é a
 * semana atual. Semana futura não tem resumo: null. Dia inválido: null.
 */
export function lerSemana(valor: string | null | undefined, agora: Date = new Date()): Semana | null {
  const atual = semanaAtual(agora)
  if (!valor) return atual
  if (!diaValido(valor)) return null
  const s = semanaDoDia(valor)
  return s.de > atual.de ? null : s
}

/** As últimas N semanas, da atual para trás — as opções do seletor. */
export function ultimasSemanas(n: number, agora: Date = new Date()): Semana[] {
  const atual = semanaAtual(agora)
  return Array.from({ length: n }, (_, i) => semanaAntes(atual, i))
}

const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`

/** "08/12 a 14/12". */
export function intervaloDaSemana(s: Semana): string {
  return `${ddmm(s.de)} a ${ddmm(s.ate)}`
}

/** "Esta semana", "Semana passada" ou "Semana de 24/11 a 30/11". */
export function rotuloDaSemana(s: Semana, agora: Date = new Date()): string {
  const atual = semanaAtual(agora)
  if (s.de === atual.de) return "Esta semana"
  if (s.de === semanaAntes(atual).de) return "Semana passada"
  return `Semana de ${intervaloDaSemana(s)}`
}

/** Dias inteiros entre dois instantes, contados no calendário de São Paulo. */
export function diasDesde(instante: Date, agora: Date = new Date()): number {
  const [a1, m1, d1] = hojeEmSaoPaulo(instante).split("-").map(Number)
  const [a2, m2, d2] = hojeEmSaoPaulo(agora).split("-").map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000)
}
