"use client"

// Campo "Tipo" da Nova Demanda do Growth, com a lista editável ali mesmo.
//
// Era um <select> nativo: bom de escolher, impossível de editar. Virou um
// combobox (padrão WAI-ARIA "select-only combobox"): o botão tem o foco e
// anuncia a opção ativa por aria-activedescendant; setas, Home/End, Enter e Esc
// funcionam como no select. Quem gere a equipe criativa vê, no pé da lista,
// "+ Novo tipo" e "Editar lista" (esconder/mostrar e excluir os próprios).
// Quem não gere só escolhe — a lista é a mesma, sem o pé.
//
// No celular a lista abre logo abaixo do campo, com a largura dele e linhas de
// 44px, que é o alvo mínimo de toque.

import { useEffect, useId, useMemo, useRef, useState } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Check, ChevronDown, Eye, EyeOff, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { fetcher } from "@/lib/fetcher"
import { erroDeCorpo, mensagemDeErro } from "@/lib/erro-cliente"
import { TIPOS_CONTEUDO } from "@/lib/growth-conteudo"
import { NOME_MAX, type ItemTipoGrowth } from "@/lib/growth-tipos"
import { inputClass, erroClass } from "./campos-formulario"

export interface DadosTiposGrowth {
  tipos: ItemTipoGrowth[]
  rotulos: Record<string, string>
  podeEditar: boolean
}

/** Enquanto a API não responde (ou se falhar), o catálogo fixo inteiro. */
const RESERVA: DadosTiposGrowth = {
  tipos: TIPOS_CONTEUDO.map((t) => ({ key: t.key, label: t.label, proprio: false, oculto: false })),
  rotulos: Object.fromEntries(TIPOS_CONTEUDO.map((t) => [t.key, t.label])),
  podeEditar: false,
}

/** A lista de tipos da empresa ativa. `ativo=false` não busca (modal fechado). */
export function useTiposGrowth(ativo = true) {
  const { data, mutate } = useSWR<DadosTiposGrowth>(ativo ? "/api/growth/tipos" : null, fetcher)
  return { ...(data ?? RESERVA), carregou: !!data, recarregar: mutate }
}

async function chamar(url: string, init: RequestInit, padrao: string) {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init })
  const texto = await res.text()
  let json: Record<string, unknown> = {}
  try { json = JSON.parse(texto) } catch { /* sem JSON */ }
  if (!res.ok) throw erroDeCorpo(json, res.status, texto, padrao)
  return json
}

export function SeletorTipoGrowth({ valor, onChange, erro, dados, recarregar }: {
  valor: string
  onChange: (key: string) => void
  erro?: string
  dados: DadosTiposGrowth
  recarregar: () => unknown
}) {
  const id = useId()
  const idLista = `${id}-lista`
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState(false)
  const [criando, setCriando] = useState(false)
  const [novoNome, setNovoNome] = useState("")
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [ativo, setAtivo] = useState(-1)
  const raiz = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const campoNovo = useRef<HTMLInputElement>(null)

  // No modo editar aparecem também os escondidos; para escolher, só os visíveis.
  const lista = useMemo(
    () => (editando ? dados.tipos : dados.tipos.filter((t) => !t.oculto)),
    [dados.tipos, editando],
  )
  const rotulo = valor ? (dados.rotulos[valor] ?? dados.tipos.find((t) => t.key === valor)?.label ?? valor) : ""

  function abrir() {
    setAberto(true)
    setAtivo(Math.max(0, lista.findIndex((t) => t.key === valor)))
  }
  function fechar(devolverFoco = true) {
    setAberto(false); setEditando(false); setCriando(false); setNovoNome("")
    if (devolverFoco) botao.current?.focus()
  }
  function escolher(key: string) {
    onChange(key)
    fechar()
  }

  // Clique fora fecha, como o select.
  useEffect(() => {
    if (!aberto) return
    function fora(e: PointerEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) fechar(false)
    }
    document.addEventListener("pointerdown", fora)
    return () => document.removeEventListener("pointerdown", fora)
  }, [aberto]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (criando) campoNovo.current?.focus() }, [criando])

  // A opção ativa sempre à vista quando se navega pelo teclado.
  useEffect(() => {
    if (!aberto || ativo < 0) return
    document.getElementById(`${id}-op-${ativo}`)?.scrollIntoView({ block: "nearest" })
  }, [ativo, aberto, id])

  function teclado(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (!aberto) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); abrir() }
      return
    }
    if (e.key === "Escape") { e.preventDefault(); fechar(); return }
    // Tab segue para dentro da lista quando há ações nela ("Novo tipo", "Editar
    // lista", botões do modo editar); quem fecha é a saída do foco do componente
    // (onBlur da raiz). Sem ações, ou com Shift+Tab, fecha como o select.
    if (e.key === "Tab") { if (e.shiftKey || !(dados.podeEditar || editando)) fechar(false); return }
    if (editando) return
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(lista.length - 1, i + 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(0, i - 1)) }
    else if (e.key === "Home") { e.preventDefault(); setAtivo(0) }
    else if (e.key === "End") { e.preventDefault(); setAtivo(lista.length - 1) }
    else if ((e.key === "Enter" || e.key === " ") && lista[ativo]) { e.preventDefault(); escolher(lista[ativo].key) }
  }

  async function criar() {
    const nome = novoNome.trim()
    if (!nome) return
    setOcupado("novo")
    try {
      const json = await chamar("/api/growth/tipos", { method: "POST", body: JSON.stringify({ nome }) }, "Não foi possível criar o tipo.")
      const tipo = json.tipo as ItemTipoGrowth
      await recarregar()
      toast.success(`Tipo "${tipo.label}" criado.`)
      escolher(tipo.key)
    } catch (e) {
      toast.error(mensagemDeErro(e, "Não foi possível criar o tipo."))
    } finally {
      setOcupado(null)
    }
  }

  async function alternar(t: ItemTipoGrowth) {
    setOcupado(t.key)
    try {
      await chamar(`/api/growth/tipos/${encodeURIComponent(t.key)}`, { method: "PATCH", body: JSON.stringify({ oculto: !t.oculto }) }, "Não foi possível mudar o tipo.")
      await recarregar()
    } catch (e) {
      toast.error(mensagemDeErro(e, "Não foi possível mudar o tipo."))
    } finally {
      setOcupado(null)
    }
  }

  async function excluir(t: ItemTipoGrowth) {
    if (!confirm(`Excluir o tipo "${t.label}"? Ele sai da lista; as demandas que já usam continuam com o nome.`)) return
    setOcupado(t.key)
    try {
      await chamar(`/api/growth/tipos/${encodeURIComponent(t.key)}`, { method: "DELETE" }, "Não foi possível excluir o tipo.")
      await recarregar()
      toast.success(`Tipo "${t.label}" excluído.`)
    } catch (e) {
      toast.error(mensagemDeErro(e, "Não foi possível excluir o tipo."))
    } finally {
      setOcupado(null)
    }
  }

  const escondidos = dados.tipos.filter((t) => t.oculto).length

  return (
    <div ref={raiz} className="relative"
      // Fecha só quando o foco vai para OUTRO campo (Tab para fora). Clicar numa
      // opção não dá foco a ela: o foco sobe para o ancestral focável mais
      // próximo, que no modal é o próprio diálogo (tabIndex=-1). Se esse caso
      // fechasse, a lista sumiria no mousedown e o clique nunca chegaria à
      // opção (foi o que aconteceu em produção, 02/12). Foco num ancestral,
      // portanto, não fecha; o clique fora de verdade é do pointerdown.
      onBlur={(e) => {
        const alvo = e.relatedTarget as Node | null
        if (!aberto || !alvo || !raiz.current) return
        if (raiz.current.contains(alvo) || alvo.contains(raiz.current)) return
        fechar(false)
      }}>
      <button
        ref={botao}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={idLista}
        aria-activedescendant={aberto && !editando && ativo >= 0 ? `${id}-op-${ativo}` : undefined}
        aria-invalid={!!erro || undefined}
        onClick={() => (aberto ? fechar() : abrir())}
        onKeyDown={teclado}
        className={cn(inputClass, "flex items-center pr-10 text-left", !rotulo && "text-zinc-600", erro && erroClass)}
      >
        <span className="truncate">{rotulo || "Escolha o tipo…"}</span>
        <ChevronDown className={cn("pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500 transition-transform", aberto && "rotate-180")} />
      </button>

      {aberto && (
        <div onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); fechar() } }}
          className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl shadow-black/50">
          {editando && (
            <p className="border-b border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-400">
              Esconda o que a equipe não usa. Tipos escondidos continuam nos cards antigos.
            </p>
          )}
          <ul id={idLista} role="listbox" aria-label="Tipo de demanda" className="max-h-72 overflow-y-auto overscroll-contain py-1">
            {lista.map((t, i) => {
              const selecionado = t.key === valor
              if (editando) {
                return (
                  <li key={t.key} id={`${id}-op-${i}`} role="option" aria-selected={selecionado} aria-disabled
                    className={cn("flex min-h-11 items-center gap-2 px-3.5 text-sm", t.oculto ? "text-zinc-600" : "text-zinc-200")}>
                    <span className={cn("flex-1 truncate", t.oculto && "line-through")}>{t.label}</span>
                    {t.proprio && <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-purple-300">da empresa</span>}
                    {ocupado === t.key ? (
                      <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
                    ) : (
                      <>
                        <button type="button" onClick={() => alternar(t)}
                          aria-label={t.oculto ? `Mostrar ${t.label}` : `Esconder ${t.label}`}
                          title={t.oculto ? "Mostrar na lista" : "Esconder da lista"}
                          className="grid h-9 w-9 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">
                          {t.oculto ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                        {t.proprio && (
                          <button type="button" onClick={() => excluir(t)} aria-label={`Excluir ${t.label}`} title="Excluir"
                            className="grid h-9 w-9 place-items-center rounded-lg text-zinc-500 hover:bg-red-500/10 hover:text-red-400">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </li>
                )
              }
              return (
                <li key={t.key} id={`${id}-op-${i}`} role="option" aria-selected={selecionado}
                  onPointerEnter={() => setAtivo(i)}
                  onClick={() => escolher(t.key)}
                  className={cn("flex min-h-11 cursor-pointer items-center gap-2 px-3.5 text-sm text-zinc-200",
                    i === ativo && "bg-purple-600/25 text-white")}>
                  <span className="flex-1 truncate">{t.label}</span>
                  {selecionado && <Check className="h-4 w-4 text-purple-300" />}
                </li>
              )
            })}
            {lista.length === 0 && <li className="px-3.5 py-3 text-sm text-zinc-500">Nenhum tipo na lista.</li>}
          </ul>

          {dados.podeEditar && (
            <div className="border-t border-zinc-800 p-1.5">
              {criando ? (
                <form className="flex items-center gap-1.5 p-1" onSubmit={(e) => { e.preventDefault(); void criar() }}>
                  <label htmlFor={`${id}-novo`} className="sr-only">Nome do novo tipo</label>
                  <input id={`${id}-novo`} ref={campoNovo} value={novoNome} maxLength={NOME_MAX}
                    onChange={(e) => setNovoNome(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setCriando(false); setNovoNome("") } }}
                    placeholder="Ex.: Roteiro de vídeo"
                    className={cn(inputClass, "min-w-0 flex-1 py-2")} />
                  <button type="submit" disabled={!novoNome.trim() || ocupado === "novo"}
                    className="flex h-10 items-center gap-1.5 rounded-lg bg-purple-600 px-3 text-sm font-semibold text-white disabled:opacity-50">
                    {ocupado === "novo" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Criar"}
                  </button>
                </form>
              ) : (
                <div className="flex gap-1.5">
                  {!editando && (
                    <button type="button" onClick={() => setCriando(true)}
                      className="flex min-h-11 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-purple-300 hover:bg-purple-500/10">
                      <Plus className="h-4 w-4" /> Novo tipo
                    </button>
                  )}
                  <button type="button" onClick={() => { setEditando((v) => !v); setAtivo(-1) }}
                    aria-pressed={editando}
                    className={cn("flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm font-medium",
                      editando ? "flex-1 justify-center bg-purple-600 text-white" : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200")}>
                    {editando ? <><Check className="h-4 w-4" /> Concluir</> : <><Pencil className="h-4 w-4" /> Editar lista{escondidos > 0 && <span className="text-xs text-zinc-500">({escondidos} escondido{escondidos > 1 ? "s" : ""})</span>}</>}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
