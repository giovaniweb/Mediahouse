// Busca do Acervo de vídeos (tela /acervo). Roda no navegador, sobre a lista
// inteira: são ~4 mil vídeos com a transcrição de cada um, e buscar no cliente
// responde a cada tecla sem chamar o servidor (nem a Vercel).
//
// Portada do protótipo estático de 08/12/2026 (~/Movies/NuFlow_pagina), que o
// Giovani testou: mesma normalização dos nomes de equipamento, termos entre
// aspas, tolerância de um termo a menos com 3 ou mais, e o trecho da fala com
// o minuto.

/** Um vídeo como vem do índice publicado (ver scripts/acervo/publicar-acervo.mjs). */
export type VideoDoAcervo = {
  nome: string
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

export const COLUNAS_DO_INDICE = ["nome", "ano", "formato", "equipamento", "duracao", "driveId", "miniatura", "bytes", "legenda", "falas"] as const

export function lerIndice(indice: IndiceDoAcervo): VideoDoAcervo[] {
  if (indice?.versao !== 1 || !Array.isArray(indice.itens)) throw new Error("Índice do acervo em formato desconhecido")
  const pos = Object.fromEntries(COLUNAS_DO_INDICE.map((c) => [c, indice.colunas.indexOf(c)]))
  const s = (l: unknown[], c: string) => (pos[c] >= 0 && typeof l[pos[c]] === "string" ? (l[pos[c]] as string) : "")
  const n = (l: unknown[], c: string) => (pos[c] >= 0 && typeof l[pos[c]] === "number" ? (l[pos[c]] as number) : 0)
  return indice.itens.map((l) => ({
    nome: s(l, "nome"),
    ano: s(l, "ano"),
    formato: s(l, "formato"),
    equipamento: s(l, "equipamento") || "Sem equipamento",
    duracao: n(l, "duracao"),
    driveId: s(l, "driveId"),
    miniatura: s(l, "miniatura"),
    bytes: n(l, "bytes"),
    legenda: s(l, "legenda"),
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
 * Termos da busca. "Entre aspas" vira um termo só, e as palavras vazias saem.
 * O trecho sem aspas é normalizado inteiro antes de partir em palavras, para
 * "hi pro" virar "hipro" (partindo antes, sobrariam "hi" e "pro" soltos).
 */
export function termosDaBusca(q: string): string[] {
  const r: string[] = []
  for (const m of q.matchAll(/"([^"]+)"|([^"]+)/g)) {
    if (m[1] !== undefined) {
      const n = normalizar(m[1])
      if (n) r.push(n)
    } else {
      for (const p of normalizar(m[2]).split(" ")) if (p && !PALAVRAS_VAZIAS.has(p)) r.push(p)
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

export type Ordem = "relevancia" | "recentes" | "duracao" | "nome"
export type Filtros = { formato?: string; equipamento?: string; ano?: string }

type Preparado = { v: VideoDoAcervo; i: number; nn: string; nf: string[]; tudo: string }

/** Pré-processa a lista uma vez (normalizar 4 mil transcrições a cada tecla seria lento). */
export function prepararAcervo(videos: VideoDoAcervo[]): Preparado[] {
  return videos.map((v, i) => {
    const nn = normalizar(v.nome + " " + v.equipamento)
    const nf = v.falas.map((f) => normalizar(f[1]))
    return { v, i, nn, nf, tudo: nn + " | " + normalizar(v.legenda) + " | " + nf.join(" ") }
  })
}

export type Resultado = {
  video: VideoDoAcervo
  /** Até dois trechos da fala que bateram com a busca, em ordem de tempo. */
  trechos: { segundos: number; texto: string }[]
}

const anoNumerico = (ano: string) => (/^\d{4}$/.test(ano) ? Number(ano) : 0)

export function buscarNoAcervo(lista: Preparado[], q: string, filtros: Filtros, ordem: Ordem): Resultado[] {
  const termos = termosDaBusca(q)
  // Com 3 termos ou mais, um pode faltar: quem busca "unyque pro flacidez braço"
  // quer ver o vídeo que fala de flacidez no braço sem dizer "pro".
  const minimo = termos.length >= 3 ? termos.length - 1 : termos.length
  const achados: { p: Preparado; pontos: number; trechos: [number, number][] }[] = []
  for (const p of lista) {
    const v = p.v
    if (filtros.ano && v.ano !== filtros.ano) continue
    if (filtros.formato && v.formato !== filtros.formato) continue
    if (filtros.equipamento && v.equipamento !== filtros.equipamento) continue
    let pontos = 0
    let trechos: [number, number][] = []
    if (termos.length) {
      const bateram = termos.filter((t) => contem(p.tudo, t)).length
      if (bateram < minimo) continue
      p.nf.forEach((n, i) => {
        const k = termos.filter((t) => contem(n, t)).length
        if (k) trechos.push([k, i])
      })
      trechos.sort((a, b) => b[0] - a[0] || a[1] - b[1])
      pontos = bateram * 1000 + trechos.reduce((s, a) => s + a[0], 0) + (termos.some((t) => contem(p.nn, t)) ? 500 : 0)
      trechos = trechos.slice(0, 2).sort((a, b) => a[1] - b[1])
    }
    achados.push({ p, pontos, trechos })
  }
  if (ordem === "relevancia" && termos.length) achados.sort((a, b) => b.pontos - a.pontos)
  else if (ordem === "recentes" || ordem === "relevancia") achados.sort((a, b) => anoNumerico(b.p.v.ano) - anoNumerico(a.p.v.ano) || a.p.i - b.p.i)
  else if (ordem === "duracao") achados.sort((a, b) => b.p.v.duracao - a.p.v.duracao)
  else if (ordem === "nome") achados.sort((a, b) => a.p.v.nome.localeCompare(b.p.v.nome, "pt"))
  return achados.map(({ p, trechos }) => ({
    video: p.v,
    trechos: trechos.map(([, i]) => ({ segundos: p.v.falas[i][0], texto: p.v.falas[i][1] })),
  }))
}

/**
 * Parte o texto em pedaços para realçar as palavras da busca. Devolve pedaços
 * (e não HTML) para a tela montar com <mark> sem dangerouslySetInnerHTML.
 */
export function partesRealcadas(texto: string, termos: string[]): { texto: string; realce: boolean }[] {
  const palavras = [...new Set(termos.flatMap((t) => t.split(" ")))].filter((p) => p.length > 2)
  if (!palavras.length) return [{ texto, realce: false }]
  const partes: { texto: string; realce: boolean }[] = []
  let ultimo = 0
  for (const m of texto.matchAll(/[\p{L}\p{N}]+/gu)) {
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
