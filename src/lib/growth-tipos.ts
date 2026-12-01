// Tipos de demanda do Growth POR EMPRESA (01/12/2026).
//
// O catálogo fixo (TIPOS_CONTEUDO, em growth-conteudo.ts) continua sendo a
// base: é ele que sabe quais campos cada tipo pergunta. Por cima dele, cada
// empresa guarda na tabela `tipos_demanda_growth` só o que mudou:
//   - um tipo do catálogo que ela escondeu (linha com proprio=false, oculto=true);
//   - um tipo que ela criou (proprio=true, só nome; o formulário pergunta a
//     descrição padrão e o rodapé de sempre).
//
// Esconder nunca apaga: os cards antigos guardam a chave em `Demanda.tipoVideo`
// e continuam com o rótulo. Excluir um tipo próprio também não apaga a linha —
// marca `excluido`, para o rótulo seguir aparecendo no histórico e para o mesmo
// nome poder voltar sem duplicar.
//
// Este arquivo é lógica pura (sem Prisma, sem React) — testado em
// tests/unit/growth-tipos.spec.ts.

import {
  TIPOS_CONTEUDO, CHAVE_DESCRICAO, temDecisaoDePeca, type TipoConteudo,
} from "@/lib/growth-conteudo"
import { tipoConhecido } from "@/lib/tipos-demanda"

/** Linha da tabela, como as rotas a leem. */
export interface LinhaTipoGrowth {
  chave: string
  label: string | null
  proprio: boolean
  oculto: boolean
  excluido: boolean
}

/** Um item da lista do campo Tipo. */
export interface ItemTipoGrowth {
  key: string
  label: string
  proprio: boolean
  oculto: boolean
}

export const NOME_MIN = 2
export const NOME_MAX = 40

/** Caixa, espaços e acentos não distinguem nomes: "Revista Digital" = " revista  digital". */
export function normalizarNome(nome: string): string {
  return nome.trim().replace(/\s+/g, " ").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

/** Nome como a pessoa digitou, sem espaços sobrando. */
export function limparNome(nome: string): string {
  return nome.trim().replace(/\s+/g, " ")
}

/**
 * A chave gravada em `Demanda.tipoVideo`. Legível de propósito
 * ("Revista digital" → "revista_digital"): telas que não carregam a lista da
 * empresa (o link do cliente, via `rotuloDoTipo`) mostram o nome quase igual,
 * em vez de um código.
 */
export function chaveDoNome(nome: string): string {
  return normalizarNome(nome).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60)
}

export type ErroNome = "curto" | "longo" | "reservado"

/**
 * O nome pode virar tipo próprio? Recusa o que colidiria com um tipo que já
 * existe no sistema — do catálogo, do legado (story, material gráfico) ou do
 * audiovisual —, porque a mesma chave passaria a significar duas coisas.
 */
export function validarNome(nome: string): ErroNome | null {
  const limpo = limparNome(nome)
  if (limpo.length < NOME_MIN || !chaveDoNome(limpo)) return "curto"
  if (limpo.length > NOME_MAX) return "longo"
  const chave = chaveDoNome(limpo)
  const n = normalizarNome(limpo)
  const doCatalogo = TIPOS_CONTEUDO.some((t) => t.key === chave || normalizarNome(t.label) === n)
  if (doCatalogo || temDecisaoDePeca(chave) || tipoConhecido(chave)) return "reservado"
  return null
}

export const MENSAGEM_ERRO_NOME: Record<ErroNome, string> = {
  curto: `O nome precisa de pelo menos ${NOME_MIN} letras.`,
  longo: `O nome pode ter até ${NOME_MAX} caracteres.`,
  reservado: "Esse tipo já existe na lista. Se ele estiver escondido, mostre-o de novo em \"Editar lista\".",
}

/**
 * Junta o catálogo fixo com o que a empresa mudou. Devolve todos os tipos não
 * excluídos — escondidos inclusive, marcados —, em ordem alfabética.
 */
export function montarListaTipos(linhas: LinhaTipoGrowth[]): ItemTipoGrowth[] {
  const porChave = new Map(linhas.map((l) => [l.chave, l]))
  const catalogo = new Set(TIPOS_CONTEUDO.map((t) => t.key))
  const itens: ItemTipoGrowth[] = TIPOS_CONTEUDO.map((t) => ({
    key: t.key, label: t.label, proprio: false, oculto: porChave.get(t.key)?.oculto ?? false,
  }))
  for (const l of linhas) {
    // Tipo do catálogo com a mesma chave ganha: quem sabe os campos é o catálogo.
    if (!l.proprio || l.excluido || !l.label || catalogo.has(l.chave)) continue
    itens.push({ key: l.chave, label: l.label, proprio: true, oculto: l.oculto })
  }
  return itens.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
}

/** Os tipos que aparecem para escolher no formulário. */
export function tiposVisiveis(itens: ItemTipoGrowth[]): ItemTipoGrowth[] {
  return itens.filter((t) => !t.oculto)
}

/**
 * Rótulo de cada chave que a empresa já usou — próprios excluídos inclusive —,
 * para histórico, filtros e cards antigos.
 */
export function rotulosDosTipos(linhas: LinhaTipoGrowth[]): Record<string, string> {
  const r: Record<string, string> = {}
  for (const t of TIPOS_CONTEUDO) r[t.key] = t.label
  for (const l of linhas) if (l.proprio && l.label && !(l.chave in r)) r[l.chave] = l.label
  return r
}

/**
 * O formulário de um tipo próprio: só a descrição padrão. Arquivo, link de
 * referência e link dos brutos já estão no rodapé fixo.
 */
export function tipoConteudoProprio(key: string, label: string): TipoConteudo {
  return {
    key, label, campos: [{
      key: CHAVE_DESCRICAO, label: "Descrição / Direcionamento", tipo: "textarea", largura: "inteira",
      placeholder: "O que precisa ser feito, para quem e o que conta como pronto.",
      mapeiaPara: "descricao",
    }],
  }
}
