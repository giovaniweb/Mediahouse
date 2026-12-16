"use client"

// O bloco "Equipamentos / Produtos" dos formulários de criação, com a escolha
// Equipamento | Institucional no lugar do título (16/12/2026). Em Equipamento
// fica o que já havia (os `children`); em Institucional o mesmo espaço lista
// as marcas. Sem marca cadastrada na empresa, volta a ser só o título — o
// formulário não cresce para quem não usa.

import useSWR from "swr"
import { Package } from "lucide-react"
import { cn } from "@/lib/utils"
import { fetcher } from "@/lib/fetcher"
import { FOCOS, type Foco } from "@/lib/foco-demanda"
import { Seta, selectClass, erroClass } from "./campos-formulario"

export interface Marca { id: string; nome: string }

/** As marcas da empresa: os fabricantes ativos (cadastro da tela de Produtos). */
export function useMarcas(ativo: boolean) {
  const { data } = useSWR<Marca[]>(ativo ? "/api/fabricantes" : null, fetcher)
  return Array.isArray(data) ? data : []
}

export function SecaoFoco({
  foco, onFoco, marcaId, onMarca, marcas, erroMarca, children, classeSelect = selectClass,
}: {
  foco: Foco
  onFoco: (f: Foco) => void
  marcaId: string
  onMarca: (id: string) => void
  marcas: Marca[]
  erroMarca?: string
  /** O seletor de equipamentos e a dica, como já eram. */
  children: React.ReactNode
  classeSelect?: string
}) {
  const comEscolha = marcas.length > 0
  return (
    <section className="min-w-0">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-purple-500/15 text-purple-400">
          <Package className="h-3.5 w-3.5" />
        </span>
        {comEscolha ? (
          <div role="radiogroup" aria-label="Do que é o vídeo" className="flex flex-1 gap-2">
            {FOCOS.map(({ id, nome }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={foco === id}
                onClick={() => onFoco(id)}
                className={cn(
                  "flex-1 rounded-xl border py-2 text-xs font-bold uppercase transition-colors",
                  foco === id
                    ? "border-purple-500 bg-purple-600/20 text-purple-200"
                    : "border-zinc-800 bg-zinc-900/70 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300",
                )}
              >
                {nome}
              </button>
            ))}
          </div>
        ) : (
          <h3 className="text-sm font-semibold text-zinc-100">Equipamentos / Produtos</h3>
        )}
      </div>
      <div className="space-y-4">
        {comEscolha && foco === "institucional" ? (
          <>
            <div className="relative">
              <select
                aria-label="Marca"
                value={marcaId}
                onChange={(e) => onMarca(e.target.value)}
                className={cn(classeSelect, erroMarca && erroClass)}
              >
                <option value="">Escolher a marca…</option>
                {marcas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
              <Seta />
            </div>
            {erroMarca
              ? <p className="text-xs text-red-400">{erroMarca}</p>
              : <p className="text-xs text-zinc-600">Vídeo de evento ou de marca, sem um equipamento. As marcas são os fabricantes da tela de Produtos.</p>}
          </>
        ) : children}
      </div>
    </section>
  )
}
