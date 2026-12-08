"use client"
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { Download, ExternalLink, Film, Image as ImageIcon, Play, Search, X } from "lucide-react"
import { Header } from "@/components/layout/Header"
import { PageIntro } from "@/components/layout/PageIntro"
import visual from "@/components/layout/WorkspaceVisual.module.css"
import { LogoNuFlow } from "@/components/marca/Marca"
import {
  buscarNoAcervo, duracaoLegivel, lerIndice, linkParaBaixar, linkParaVer, partesRealcadas, prepararAcervo,
  tamanhoLegivel, termosDaBusca, type Grupo, type IndiceDoAcervo, type Ordem, type Resultado,
} from "@/lib/acervo-busca"

const PASSO = 48
const campo = "rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-2 focus:ring-purple-500/30"
const ativo = "border-purple-400/60 text-purple-200"

type Estado = { tipo: "carregando" } | { tipo: "erro"; mensagem: string } | { tipo: "pronto"; lista: ReturnType<typeof prepararAcervo>; geradoEm: string }

/**
 * A tela do Acervo. Dentro do painel (com login) ou, com `publico` = token, no
 * link público /v/<token>: mesma busca e mesmos cartões, sem o painel em volta.
 */
export function AcervoVideos({ publico }: { publico?: string } = {}) {
  const api = publico ? `/api/publico/acervo/${encodeURIComponent(publico)}` : "/api/acervo"
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" })
  const [q, setQ] = useState("")
  const [formato, setFormato] = useState("")
  const [equipamento, setEquipamento] = useState("")
  const [ano, setAno] = useState("")
  const [ordem, setOrdem] = useState<Ordem>("relevancia")
  const [pagina, setPagina] = useState({ chave: "", n: PASSO })
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({})
  const pedidas = useRef(new Set<string>())
  const fim = useRef<HTMLDivElement>(null)
  const topo = useRef<HTMLDivElement>(null)
  const busca = useDeferredValue(q)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const r = await fetch(api, { cache: "no-store" })
        const b = await r.json()
        if (!r.ok) throw new Error(b.error ?? "Não foi possível abrir o acervo")
        const ri = await fetch(b.indiceUrl)
        if (!ri.ok) throw new Error("Não foi possível baixar a lista do acervo. Recarregue a página.")
        const indice = (await ri.json()) as IndiceDoAcervo
        if (vivo) setEstado({ tipo: "pronto", lista: prepararAcervo(lerIndice(indice)), geradoEm: indice.geradoEm })
      } catch (e) {
        if (vivo) setEstado({ tipo: "erro", mensagem: e instanceof Error ? e.message : "Não foi possível abrir o acervo" })
      }
    })()
    return () => { vivo = false }
  }, [api])

  const lista = estado.tipo === "pronto" ? estado.lista : null
  const opcoes = useMemo(() => {
    const unicos = (vals: string[]) => [...new Set(vals)].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt"))
    return { equipamentos: unicos(lista?.map((p) => p.v.equipamento) ?? []), anos: unicos(lista?.map((p) => p.v.ano) ?? []) }
  }, [lista])
  const termos = useMemo(() => termosDaBusca(busca), [busca])
  const resultados = useMemo(
    () => (lista ? buscarNoAcervo(lista, busca, { formato, equipamento, ano }, ordem) : []),
    [lista, busca, formato, equipamento, ano, ordem]
  )
  // Quantos cartões estão na tela, por busca: busca nova volta aos primeiros 48.
  const chave = JSON.stringify([busca, formato, equipamento, ano, ordem])
  const chaveAtual = useRef(chave)
  const mostrados = pagina.chave === chave ? pagina.n : PASSO
  const visiveis = useMemo(() => resultados.slice(0, mostrados), [resultados, mostrados])

  // Nova busca: volta ao começo da lista.
  useEffect(() => {
    chaveAtual.current = chave
    topo.current?.scrollIntoView({ block: "nearest" })
  }, [chave])

  // Carregar ao rolar.
  useEffect(() => {
    const el = fim.current
    if (!el) return
    const obs = new IntersectionObserver((e) => { if (e[0].isIntersecting) setPagina((p) => ({ chave: chaveAtual.current, n: (p.chave === chaveAtual.current ? p.n : PASSO) + PASSO })) }, { rootMargin: "1200px" })
    obs.observe(el)
    return () => obs.disconnect()
  }, [lista])

  // Miniaturas: URL assinada, pedida em lote para os cartões que entram na tela.
  const pedirMiniaturas = useCallback(async (arquivos: string[]) => {
    const novos = arquivos.filter((a) => a && !pedidas.current.has(a))
    if (!novos.length) return
    novos.forEach((a) => pedidas.current.add(a))
    for (let i = 0; i < novos.length; i += 100) {
      try {
        const r = await fetch(`${api}/miniaturas`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arquivos: novos.slice(i, i + 100) }) })
        if (r.ok) {
          const { urls } = await r.json()
          setMiniaturas((m) => ({ ...m, ...urls }))
        }
      } catch { /* cartão fica com o ícone no lugar da imagem */ }
    }
  }, [api])
  useEffect(() => { pedirMiniaturas(visiveis.map((r) => r.video.miniatura)) }, [visiveis, pedirMiniaturas])

  const filtrando = !!(q || formato || equipamento || ano)
  const limpar = () => { setQ(""); setFormato(""); setEquipamento(""); setAno("") }

  const abertura = (
    <PageIntro
      eyebrow={publico ? "ACERVO DE VÍDEOS" : "AUDIOVISUAL / ACERVO"}
      title="Ache o vídeo pelo que é dito nele."
      description="Todo o acervo guardado no Google Drive, com a fala transcrita. Busque pelo nome, pelo equipamento ou por uma frase, e baixe direto do Drive."
    />
  )
  const conteudo = <>
    {abertura}
    <div ref={topo} className="sticky top-0 z-20 border-b border-zinc-800 bg-[#0f1115]/90 px-4 pb-3 pt-4 backdrop-blur-md md:px-6">
      <label className="relative block">
        <span className="sr-only">Buscar no acervo</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input
          type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoFocus
          placeholder="Nome ou fala: lipedema, Unyque Pro, flacidez…"
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-3 pl-12 pr-4 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-purple-400/60 focus:outline-none focus:ring-4 focus:ring-purple-500/15"
        />
      </label>
      {/* No celular, os filtros cabem numa linha que rola para o lado: a faixa
          fixa no topo não pode comer metade da tela. */}
      <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&>*]:shrink-0">
        <div role="group" aria-label="Formato" className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5">
          {[["", "Todos"], ["Horizontal", "Horizontal"], ["Vertical", "Vertical"]].map(([v, rotulo]) => (
            <button key={v} type="button" aria-pressed={formato === v} onClick={() => setFormato(v)}
              className={`min-h-9 rounded-md px-3 text-sm transition-colors ${formato === v ? "bg-purple-600 font-medium text-white" : "text-zinc-400 hover:text-zinc-100"}`}>{rotulo}</button>
          ))}
        </div>
        <select aria-label="Equipamento" value={equipamento} onChange={(e) => setEquipamento(e.target.value)} className={`${campo} max-w-[200px] ${equipamento ? ativo : ""}`}>
          <option value="">Equipamento</option>
          {opcoes.equipamentos.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select aria-label="Ano" value={ano} onChange={(e) => setAno(e.target.value)} className={`${campo} ${ano ? ativo : ""}`}>
          <option value="">Ano</option>
          {opcoes.anos.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select aria-label="Ordem" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={campo}>
          <option value="relevancia">Mais relevantes</option>
          <option value="recentes">Mais novos</option>
          <option value="duracao">Mais longos</option>
          <option value="nome">Título (A–Z)</option>
        </select>
        {filtrando && <button type="button" onClick={limpar} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-purple-300 hover:text-purple-200"><X className="h-4 w-4" aria-hidden="true" />Limpar</button>}
        {estado.tipo === "pronto" && <span role="status" className="ml-auto text-sm tabular-nums text-zinc-400">{resultados.length.toLocaleString("pt-BR")} {resultados.length === 1 ? "vídeo" : "vídeos"}</span>}
      </div>
    </div>

    <main className="px-4 pb-20 pt-5 md:px-6">
      {estado.tipo === "carregando" && <p role="status" className="py-16 text-center text-sm text-zinc-400">Abrindo o acervo…</p>}
      {estado.tipo === "erro" && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{estado.mensagem}</p>}
      {estado.tipo === "pronto" && !resultados.length && (
        <div className="rounded-xl border border-dashed border-zinc-700 px-6 py-14 text-center">
          <Film className="mx-auto mb-3 h-7 w-7 text-zinc-500" aria-hidden="true" />
          <p className="text-zinc-200">Nada encontrado.</p>
          <p className="mt-1 text-sm text-zinc-400">Tente menos palavras ou tire um filtro.</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
        {visiveis.map((r) => <Cartao key={r.video.driveId || r.video.nome} r={r} termos={termos} miniatura={miniaturas[r.video.miniatura]} />)}
      </div>
      <div ref={fim} className="h-px" />
      {estado.tipo === "pronto" && <p className="mt-10 text-center text-xs text-zinc-500">Lista publicada em {new Date(estado.geradoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>}
    </main>
  </>

  if (!publico) return <><Header title="Acervo de vídeos" />{conteudo}</>
  // Fora do painel: a mesma camada de cores do v8 (WorkspaceVisual), com a marca
  // do NuFlow no topo no lugar da barra lateral.
  return (
    <div className={`min-h-dvh bg-[#0f1115] ${visual.workspace}`}>
      <header className="flex items-center justify-between gap-4 border-b px-4 md:px-6">
        <LogoNuFlow className="text-lg text-white" />
        <span className="text-sm text-zinc-400">Acervo de vídeos</span>
      </header>
      <div className="mx-auto max-w-[1600px]">{conteudo}</div>
    </div>
  )
}

function Realce({ texto, termos }: { texto: string; termos: Grupo[] }) {
  return <>{partesRealcadas(texto, termos).map((p, i) => p.realce ? <mark key={i} className="rounded-sm bg-purple-400/30 px-px text-purple-100">{p.texto}</mark> : p.texto)}</>
}

function Cartao({ r, termos, miniatura }: { r: Resultado; termos: Grupo[]; miniatura?: string }) {
  const v = r.video
  const vertical = v.formato === "Vertical"
  const ver = linkParaVer(v.driveId)
  const baixar = linkParaBaixar(v.driveId)
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 transition-colors hover:border-zinc-700">
      <a href={ver ?? undefined} target="_blank" rel="noopener noreferrer" aria-label={`Ver ${v.titulo} no Drive`} className="relative block aspect-[16/10] overflow-hidden bg-zinc-800">
        {/* URL assinada do storage: o otimizador de imagem do Next só gastaria a Vercel. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {miniatura && vertical && <img src={miniatura} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-xl brightness-75" />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {miniatura ? <img src={miniatura} alt="" loading="lazy" className={`relative h-full w-full ${vertical ? "object-contain" : "object-cover"}`} />
          : <span className="absolute inset-0 grid place-items-center" aria-hidden="true"><Film className="h-7 w-7 text-zinc-600" /></span>}
        <span className="absolute inset-0 grid place-items-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/90"><Play className="ml-0.5 h-5 w-5 fill-zinc-900 text-zinc-900" /></span>
        </span>
        <span className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">{vertical ? "9:16" : "16:9"}</span>
        {v.duracao > 0 && <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">{duracaoLegivel(v.duracao)}</span>}
      </a>
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-3.5">
        <div className="min-w-0 space-y-1">
          <h2 title={v.sinopse || v.titulo} className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-zinc-100 sm:text-sm"><Realce texto={v.titulo} termos={termos} /></h2>
          {v.sinopse && !r.trechos.length && <p className="line-clamp-2 text-[13px] leading-snug text-zinc-400"><Realce texto={v.sinopse} termos={termos} /></p>}
          <p title={v.nome} className="truncate text-[11px] text-zinc-500 opacity-80">{v.nome}</p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full border border-purple-400/30 bg-purple-500/10 px-2 py-0.5 font-medium text-purple-200">{v.equipamento}</span>
          {v.ano && <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-zinc-400">{v.ano}</span>}
        </div>
        {r.trechos.length > 0 && (
          <div className="hidden space-y-1 text-[13px] leading-snug text-zinc-400 sm:block">
            {r.trechos.map((t, i) => (
              <p key={i} className="line-clamp-2">
                <a href={linkParaVer(v.driveId, t.segundos) ?? undefined} target="_blank" rel="noopener noreferrer" className="mr-1.5 font-semibold tabular-nums text-purple-300 hover:text-purple-200">{duracaoLegivel(t.segundos)}</a>
                <Realce texto={t.texto} termos={termos} />
              </p>
            ))}
          </div>
        )}
        {r.naImagem && (
          <div className="hidden text-[13px] leading-snug text-zinc-400 sm:block">
            <p className="line-clamp-3">
              <span className="mr-1 inline-flex items-center gap-1 font-semibold text-purple-300"><ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />Na imagem:</span>
              <Realce texto={r.naImagem} termos={termos} />
            </p>
          </div>
        )}
        <div className="mt-auto flex gap-2 pt-1">
          {baixar ? <>
            <a href={baixar} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-purple-600 px-2 text-sm font-medium text-white hover:bg-purple-500">
              <Download className="h-4 w-4" aria-hidden="true" />Baixar<span className="hidden font-normal text-purple-100/80 sm:inline">· {tamanhoLegivel(v.bytes)}</span>
            </a>
            <a href={ver ?? undefined} target="_blank" rel="noopener noreferrer" title="Ver no Drive" className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-sm text-zinc-200 hover:border-zinc-500">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Ver</span>
            </a>
          </> : <span className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-dashed border-zinc-700 text-sm text-zinc-500">Ainda sem link</span>}
        </div>
      </div>
    </article>
  )
}
