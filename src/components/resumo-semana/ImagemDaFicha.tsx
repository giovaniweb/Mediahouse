"use client"

// "Ver imagem": a ficha como sai no relatório de sexta, para conferir e baixar.

import { Download } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { NOME_DA_AREA } from "@/lib/resumo-semana-texto"
import type { AreaDoResumo } from "@/lib/resumo-semana"
import styles from "./ResumoSemana.module.css"

export function ImagemDaFicha({ area, semana, onFechar }: { area: AreaDoResumo | null; semana: string; onFechar: () => void }) {
  const url = area ? `/api/resumo-semana/imagem?area=${area}&semana=${semana}` : ""
  return <Dialog open={!!area} onOpenChange={(o) => { if (!o) onFechar() }}>
    <DialogContent className="bg-[#191b23] text-zinc-200 ring-[#303342] sm:max-w-lg">
      <DialogTitle className="text-base font-semibold text-zinc-100">Imagem do {area ? NOME_DA_AREA[area] : ""}</DialogTitle>
      <DialogDescription className="text-zinc-400">É a imagem que o relatório de sexta manda pelo WhatsApp, com os números de agora.</DialogDescription>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {area && <img src={url} alt={`Resumo da semana do ${NOME_DA_AREA[area]}`} width={1080} height={1350} className={styles.imagemFicha} />}
      {area && <a href={`${url}&baixar=1`} className={styles.botao} download><Download size={15} /> Baixar imagem</a>}
    </DialogContent>
  </Dialog>
}
