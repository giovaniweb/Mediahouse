// Busca do Acervo de vídeos (tela /acervo). Roda no navegador, sobre a lista
// inteira: são ~4 mil vídeos com a transcrição de cada um, e buscar no cliente
// responde a cada tecla sem chamar o servidor (nem a Vercel).
//
// Portada do protótipo estático de 08/12/2026 (~/Movies/NuFlow_pagina), que o
// Giovani testou: mesma normalização dos nomes de equipamento, frase entre
// aspas, grupos com radical e sinônimos pesados pela raridade (regra de
// 08/12/2026) e o trecho da fala com o minuto.
import { SINONIMOS } from "@/lib/acervo-sinonimos"

/** Um vídeo como vem do índice publicado (ver scripts/acervo/publicar-acervo.mjs). */
export type VideoDoAcervo = {
  /** Nome do arquivo no Drive. */
  nome: string
  /** Título escrito a partir da fala; sem ele, o nome do arquivo sem extensão. */
  titulo: string
  /** Uma frase sobre o vídeo. */
  sinopse: string
  /** Palavras-chave em minúsculas: entram na busca, não aparecem. */
  palavras: string
  ano: string
  formato: "Horizontal" | "Vertical" | string
  equipamento: string
  duracao: number
  driveId: string
  miniatura: string
  bytes: number
  legenda: string
  /** [segundos, texto] de cada trecho falado. */
  falas: [number, string][]
  /** Uma frase sobre o que se vê no vídeo (lida em 3 quadros). Vazia se ainda não foi descrito. */
  imagemDescricao: string
  /** A descrição mais regiões do corpo, objetos e texto da tela: entra na busca, não aparece. */
  imagemBusca: string
}

/**
 * O índice como fica no storage: compacto, em linhas, para não repetir o nome
 * dos campos 4 mil vezes. A ordem das colunas está em `COLUNAS_DO_INDICE`.
 */
export type IndiceDoAcervo = {
  versao: 1
  geradoEm: string
  colunas: string[]
  itens: unknown[][]
}

export const COLUNAS_DO_INDICE = ["nome", "ano", "formato", "equipamento", "duracao", "driveId", "miniatura", "bytes", "legenda", "falas", "imagemDescricao", "imagemBusca", "titulo", "sinopse", "palavras"] as const

export function lerIndice(indice: IndiceDoAcervo): VideoDoAcervo[] {
  if (indice?.versao !== 1 || !Array.isArray(indice.itens)) throw new Error("Índice do acervo em formato desconhecido")
  const pos = Object.fromEntries(COLUNAS_DO_INDICE.map((c) => [c, indice.colunas.indexOf(c)]))
  const s = (l: unknown[], c: string) => (pos[c] >= 0 && typeof l[pos[c]] === "string" ? (l[pos[c]] as string) : "")
  const n = (l: unknown[], c: string) => (pos[c] >= 0 && typeof l[pos[c]] === "number" ? (l[pos[c]] as number) : 0)
  return indice.itens.map((l) => ({
    nome: s(l, "nome"),
    titulo: s(l, "titulo") || s(l, "nome").replace(/\.[a-z0-9]{2,4}$/i, ""),
    sinopse: s(l, "sinopse"),
    palavras: s(l, "palavras"),
    ano: s(l, "ano"),
    formato: s(l, "formato"),
    equipamento: s(l, "equipamento") || "Sem equipamento",
    duracao: n(l, "duracao"),
    driveId: s(l, "driveId"),
    miniatura: s(l, "miniatura"),
    bytes: n(l, "bytes"),
    legenda: s(l, "legenda"),
    imagemDescricao: s(l, "imagemDescricao"),
    imagemBusca: s(l, "imagemBusca"),
    falas: Array.isArray(l[pos.falas]) ? (l[pos.falas] as [number, string][]).filter((f) => Array.isArray(f) && typeof f[1] === "string") : [],
  }))
}

/**
 * Minúsculas, sem acento, só letras e números. Os equipamentos aparecem
 * escritos de várias formas na fala transcrita e nos nomes de arquivo
 * ("Unique", "Hi Pro", "Tri-Lift", "X-Erf"); aqui viram uma grafia só.
 */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\bunique\b|\bunik\b|\bunic\b/g, "unyque")
    .replace(/\b(hi|rai|high|hy)[\s-]?pro\b/g, "hipro")
    .replace(/\btri[\s-]?lift\b/g, "trilift")
    .replace(/\bx[\s-]?erf\b|\bzerf\b|\bxerfi\b/g, "xerf")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

const PALAVRAS_VAZIAS = new Set("a o e de da do das dos na no nas nos em um uma que com para por pra the".split(" "))

/**
 * Radical da palavra: com 7 letras ou mais perde as 3 últimas (no mínimo 5
 * ficam), para "aplicação" achar "aplicar"/"aplicamos"; plural perde o "s" só com mais de 5 letras ("antes" não vira
 * "ante", senão "antes e depois" não acha nada).
 * Frase (entre aspas) fica como está.
 */
export function radical(t: string): string {
  if (t.includes(" ")) return t
  if (t.length >= 7) return t.slice(0, Math.max(5, t.length - 3))
  if (t.length > 5 && t.endsWith("s")) return t.slice(0, -1)
  return t
}

/** Um termo da busca: basta UMA das formas aparecer (radical + sinônimos). */
export type Grupo = string[]

/**
 * Grupos da busca (regra de 08/12/2026, a anterior era exigente demais). Cada
 * palavra vira um grupo com o radical e os sinônimos de acervo-sinonimos.ts;
 * "entre aspas" vira uma frase exata. Palavras vazias saem. O trecho sem aspas
 * é normalizado inteiro antes de partir, para "hi pro" virar "hipro".
 */
export function termosDaBusca(q: string): Grupo[] {
  const r: Grupo[] = []
  for (const m of q.matchAll(/"([^"]+)"|([^"]+)/g)) {
    if (m[1] !== undefined) {
      const n = normalizar(m[1])
      if (n) r.push([n])
      continue
    }
    for (const n of normalizar(m[2]).split(" ")) {
      if (!n || PALAVRAS_VAZIAS.has(n)) continue
      const rd = radical(n)
      const chave = Object.keys(SINONIMOS).find((k) => k === n || radical(k) === rd)
      r.push([...new Set([rd, ...(chave ? [chave, ...SINONIMOS[chave]] : [])])])
    }
  }
  return r
}

/**
 * O texto normalizado contém o termo? Termo curto (até 4 letras) precisa ser
 * palavra inteira — "pro" não pode achar "procedimento"; termo longo vale como
 * começo de palavra ("flacid" acha "flacidez").
 */
export function contem(normalizado: string, termo: string): boolean {
  return termo.length <= 4 ? (" " + normalizado + " ").includes(" " + termo + " ") : (" " + normalizado).includes(" " + termo)
}

const temGrupo = (normalizado: string, g: Grupo) => g.some((t) => contem(normalizado, t))

export type Ordem = "relevancia" | "recentes" | "duracao" | "nome"
export type Filtros = { formato?: string; equipamento?: string; ano?: string }

type Preparado = { v: VideoDoAcervo; i: number; nn: string; nf: string[]; ni: string; tudo: string }

/** Pré-processa a lista uma vez (normalizar 4 mil transcrições a cada tecla seria lento). */
export function prepararAcervo(videos: VideoDoAcervo[]): Preparado[] {
  return videos.map((v, i) => {
    // Título e palavras-chave valem como o nome; a sinopse, como a fala.
    const nn = normalizar([v.titulo, v.nome, v.equipamento, v.palavras].join(" "))
    const nf = v.falas.map((f) => normalizar(f[1]))
    const ni = normalizar(v.imagemBusca)
    return { v, i, nn, nf, ni, tudo: nn + " | " + normalizar(v.sinopse) + " | " + normalizar(v.legenda) + " | " + ni + " | " + nf.join(" ") }
  })
}

export type Resultado = {
  video: VideoDoAcervo
  /** Até dois trechos da fala que bateram com a busca, em ordem de tempo. */
  trechos: { segundos: number; texto: string }[]
  /**
   * O que se vê no vídeo, quando é por isso que ele aparece: a busca casou com
   * a imagem e não com a fala (ou não há busca). Vídeo sem fala passa a ser
   * achado pelo que mostra.
   */
  naImagem: string | null
}

const anoNumerico = (ano: string) => (/^\d{4}$/.test(ano) ? Number(ano) : 0)

export function buscarNoAcervo(lista: Preparado[], q: string, filtros: Filtros, ordem: Ordem): Resultado[] {
  const grupos = termosDaBusca(q)
  // Peso de cada grupo pela raridade no acervo inteiro: em "aplicação no braço",
  // "braço" (raro) pesa mais que "aplicação" (comum). O vídeo entra se cobrir
  // 60% do peso: todo vídeo de braço aparece, e os que também falam de
  // aplicação vêm primeiro.
  const pesos = grupos.map((g) => {
    let df = 0
    for (const p of lista) if (temGrupo(p.tudo, g)) df++
    return Math.log((lista.length + 1) / (df + 1)) + 0.05
  })
  const total = pesos.reduce((a, b) => a + b, 0)
  const somaDosPesos = (texto: string) => grupos.reduce((a, g, j) => a + (temGrupo(texto, g) ? pesos[j] : 0), 0)
  const achados: { p: Preparado; pontos: number; trechos: [number, number][] }[] = []
  for (const p of lista) {
    const v = p.v
    if (filtros.ano && v.ano !== filtros.ano) continue
    if (filtros.formato && v.formato !== filtros.formato) continue
    if (filtros.equipamento && v.equipamento !== filtros.equipamento) continue
    let pontos = 0
    let trechos: [number, number][] = []
    if (grupos.length) {
      const coberto = somaDosPesos(p.tudo)
      if (coberto < 0.6 * total) continue
      p.nf.forEach((n, i) => {
        const k = somaDosPesos(n)
        if (k) trechos.push([k, i])
      })
      trechos.sort((a, b) => b[0] - a[0] || a[1] - b[1])
      pontos = Math.round(coberto * 1000) + trechos.reduce((s, a) => s + a[0], 0) + (grupos.some((g) => temGrupo(p.nn, g)) ? 500 : 0)
      trechos = trechos.slice(0, 2).sort((a, b) => a[1] - b[1])
    }
    achados.push({ p, pontos, trechos })
  }
  if (ordem === "relevancia" && grupos.length) achados.sort((a, b) => b.pontos - a.pontos)
  else if (ordem === "recentes" || ordem === "relevancia") achados.sort((a, b) => anoNumerico(b.p.v.ano) - anoNumerico(a.p.v.ano) || a.p.i - b.p.i)
  else if (ordem === "duracao") achados.sort((a, b) => b.p.v.duracao - a.p.v.duracao)
  else if (ordem === "nome") achados.sort((a, b) => a.p.v.titulo.localeCompare(b.p.v.titulo, "pt"))
  return achados.map(({ p, trechos }) => ({
    video: p.v,
    trechos: trechos.map(([, i]) => ({ segundos: p.v.falas[i][0], texto: p.v.falas[i][1] })),
    naImagem: !trechos.length && p.v.imagemDescricao && (!grupos.length || grupos.some((g) => temGrupo(p.ni, g))) ? p.v.imagemDescricao : null,
  }))
}

/**
 * Parte o texto em pedaços para realçar as palavras da busca. Devolve pedaços
 * (e não HTML) para a tela montar com <mark> sem dangerouslySetInnerHTML.
 */
export function partesRealcadas(texto: string, termos: (string | Grupo)[]): { texto: string; realce: boolean }[] {
  const palavras = [...new Set(termos.flat().flatMap((t) => t.split(" ")))].filter((p) => p.length > 2)
  if (!palavras.length) return [{ texto, realce: false }]
  const partes: { texto: string; realce: boolean }[] = []
  let ultimo = 0
  // \p{M}: nome de arquivo do Mac vem com o acento separado da letra (NFD), e
  // sem ele "braço" partia em "brac" + "o" e não realçava.
  for (const m of texto.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const n = normalizar(m[0])
    if (!palavras.some((p) => n === p || (p.length > 3 && n.startsWith(p)))) continue
    if (m.index! > ultimo) partes.push({ texto: texto.slice(ultimo, m.index), realce: false })
    partes.push({ texto: m[0], realce: true })
    ultimo = m.index! + m[0].length
  }
  if (ultimo < texto.length) partes.push({ texto: texto.slice(ultimo), realce: false })
  return partes
}

export function duracaoLegivel(segundos: number): string {
  const s = Math.floor(segundos)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0")
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`
}

export function tamanhoLegivel(bytes: number): string {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.max(1, Math.round(bytes / 1e6)) + " MB"
}

// Links do Google Drive. O ID é o único vínculo com o arquivo: os vídeos ficam em
// NuFlow/2026/Tudo Videos/, e mover/renomear lá não quebra nada aqui.
const ID_DO_DRIVE = /^[A-Za-z0-9_-]{10,}$/
export function linkParaBaixar(driveId: string): string | null {
  return ID_DO_DRIVE.test(driveId) ? `https://drive.usercontent.google.com/download?id=${driveId}&export=download&confirm=t` : null
}
export function linkParaVer(driveId: string, segundos?: number): string | null {
  if (!ID_DO_DRIVE.test(driveId)) return null
  return `https://drive.google.com/file/d/${driveId}/view` + (segundos ? `?t=${Math.max(0, Math.floor(segundos) - 1)}` : "")
}
