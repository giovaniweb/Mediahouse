"use client"

// A Nova Demanda com o departamento escolhível (16/12/2026): abre no
// formulário da tela de onde a pessoa veio e troca para o outro pelo "Vai
// para" do topo, sem sair da página. Ver TrocaDepartamento.
//
// O Growth só aparece como opção para quem vê o Growth (a mesma regra do menu,
// lib/painel-departamento.ts). Pedir vídeo ao Audiovisual qualquer um pede.

import { useState } from "react"
import { useMe } from "@/hooks/usePermissoes"
import { acessoDasAreas } from "@/lib/painel-departamento"
import { NovaDemandaModal } from "./NovaDemandaModal"
import { NovaDemandaGrowthModal } from "./NovaDemandaGrowthModal"
import type { DepartamentoDoPedido } from "./TrocaDepartamento"

export function NovaDemandaPorDepartamento({ open, inicial, onClose, onCreatedGrowth, prefill }: {
  open: boolean
  inicial: DepartamentoDoPedido
  onClose: () => void
  /** Depois de criar no Growth (o do Audiovisual abre a ficha da demanda). */
  onCreatedGrowth?: () => void
  prefill?: { videomakerId?: string; editorId?: string }
}) {
  const { data: me } = useMe()
  const podeGrowth = acessoDasAreas(me)?.growth ?? false

  // Cada vez que abre, começa no departamento da tela.
  const [departamento, setDepartamento] = useState(inicial)
  const [abertoAntes, setAbertoAntes] = useState(open)
  if (open !== abertoAntes) {
    setAbertoAntes(open)
    if (open) setDepartamento(inicial)
  }

  const trocar = podeGrowth ? setDepartamento : undefined
  // Quem abriu no Growth chegou lá porque vê o Growth.
  const emGrowth = departamento === "growth" && (podeGrowth || inicial === "growth")

  return (
    <>
      <NovaDemandaModal
        open={open && !emGrowth}
        onClose={onClose}
        prefill={prefill}
        trocarDepartamento={trocar}
      />
      <NovaDemandaGrowthModal
        open={open && emGrowth}
        onClose={onClose}
        onCreated={() => { onClose(); onCreatedGrowth?.() }}
        trocarDepartamento={setDepartamento}
      />
    </>
  )
}
