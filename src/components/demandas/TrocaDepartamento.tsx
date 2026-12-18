"use client"

// "Vai para: Audiovisual | Growth", no topo dos dois formulários de Nova
// Demanda (16/12/2026).
//
// A área da demanda é decidida pelo formulário que a pessoa abriu, e os dois
// se chamavam "Nova Demanda" e tinham a mesma cara. O Paulo (solicitante do
// Growth) abria pelo "Novo pedido" da tela inicial — que sempre levava ao do
// Audiovisual — e o "+" da coluna Entrada do quadro do Growth também levava
// ao do Audiovisual. A demanda caía no departamento errado sem a tela dizer
// nada. Agora o departamento está escrito e dá para trocar antes de preencher.

import { Clapperboard, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

export type DepartamentoDoPedido = "audiovisual" | "growth"

const OPCOES: { id: DepartamentoDoPedido; nome: string; dica: string; Icone: typeof Clapperboard }[] = [
  { id: "audiovisual", nome: "Audiovisual", dica: "vídeo, corte, edição, gravação", Icone: Clapperboard },
  { id: "growth", nome: "Growth", dica: "arte, post, carrossel, site, e-mail", Icone: Sparkles },
]

export const NOME_DO_DEPARTAMENTO: Record<DepartamentoDoPedido, string> = {
  audiovisual: "Audiovisual",
  growth: "Growth",
}

export function TrocaDepartamento({ atual, onTrocar }: {
  atual: DepartamentoDoPedido
  /** Sem ele, só mostra para onde vai (quem não vê o Growth não troca). */
  onTrocar?: (para: DepartamentoDoPedido) => void
}) {
  const opcoes = onTrocar ? OPCOES : OPCOES.filter((o) => o.id === atual)
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3">
      <span id="vai-para" className="text-xs font-medium text-zinc-400">Vai para</span>
      <div role="radiogroup" aria-labelledby="vai-para" className="flex flex-wrap gap-2">
        {opcoes.map(({ id, nome, dica, Icone }) => {
          const marcado = id === atual
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={marcado}
              disabled={!onTrocar}
              onClick={() => { if (!marcado) onTrocar?.(id) }}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors disabled:cursor-default",
                marcado
                  ? "border-purple-500 bg-purple-600/20 text-purple-100"
                  : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
              )}
            >
              <Icone className={cn("h-4 w-4 shrink-0", marcado ? "text-purple-300" : "text-zinc-500")} aria-hidden />
              <span className="font-semibold">{nome}</span>
              <span className="hidden text-xs text-zinc-500 sm:inline">· {dica}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
