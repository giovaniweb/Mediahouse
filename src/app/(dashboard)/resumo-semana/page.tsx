"use client"

// Resumo da semana (16/12/2026): o que foi entregue, o que andou e o que está
// aberto, uma ficha por departamento. É para a diretoria e a gestão — a rota
// devolve 403 a quem não é admin ou gestor da empresa ativa.

import { useState } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Copy, Printer } from "lucide-react"
import { Header } from "@/components/layout/Header"
import { FichaDaSemanaCard } from "@/components/resumo-semana/FichaDaSemana"
import { ImagemDaFicha } from "@/components/resumo-semana/ImagemDaFicha"
import { RelatorioDeSexta } from "@/components/resumo-semana/RelatorioDeSexta"
import styles from "@/components/resumo-semana/ResumoSemana.module.css"
import { fetcher } from "@/lib/fetcher"
import { useMe } from "@/hooks/usePermissoes"
import { acessoDasAreas } from "@/lib/painel-departamento"
import type { AreaDoResumo, FichaDaSemana } from "@/lib/resumo-semana"
import { textoDoResumo } from "@/lib/resumo-semana-texto"
import { intervaloDaSemana, rotuloDaSemana, semanaAtual, ultimasSemanas } from "@/lib/semana"

type Resposta = { fichas: FichaDaSemana[] }

export default function ResumoDaSemanaPage() {
  const { data: me } = useMe()
  const acesso = acessoDasAreas(me)
  const [semana, setSemana] = useState(() => semanaAtual().de)
  const [imagem, setImagem] = useState<AreaDoResumo | null>(null)
  const opcoes = ultimasSemanas(12)
  const escolhida = opcoes.find((s) => s.de === semana) ?? opcoes[0]
  const rotulo = rotuloDaSemana(escolhida)
  const { data, error, isLoading, mutate } = useSWR<Resposta>(acesso?.gestor ? `/api/resumo-semana?semana=${semana}` : null, fetcher)
  const fichas = data?.fichas?.filter((f) => f.semana.de === semana)

  async function copiar() {
    if (!fichas?.length) return
    try {
      await navigator.clipboard.writeText(textoDoResumo(fichas, rotulo))
      toast.success("Resumo copiado. É só colar no WhatsApp.")
    } catch {
      toast.error("Não foi possível copiar. Tente de novo.")
    }
  }

  return <>
    <Header title="Resumo da semana" />
    <main className={styles.pagina} aria-busy={isLoading}>
      <div className={styles.topo}>
        <div>
          <p className={styles.eyebrow}>RESUMO DA SEMANA · DIRETORIA</p>
          <h1>{rotulo}</h1>
          <p>{intervaloDaSemana(escolhida)} · segunda a domingo. Entregue = aprovado pelo cliente.</p>
        </div>
        <div className={styles.controles}>
          <label className="sr-only" htmlFor="semana">Semana</label>
          <select id="semana" value={semana} onChange={(e) => setSemana(e.target.value)}>
            {opcoes.map((s) => <option key={s.de} value={s.de}>{rotuloDaSemana(s)}{rotuloDaSemana(s).startsWith("Semana de") ? "" : ` (${intervaloDaSemana(s)})`}</option>)}
          </select>
          <button type="button" className={styles.botao} onClick={copiar} disabled={!fichas?.length}><Copy size={15} /> Copiar resumo</button>
          <button type="button" className={`${styles.botao} ${styles.botaoNeutro}`} onClick={() => window.print()}><Printer size={15} /> Imprimir</button>
        </div>
      </div>

      {acesso && !acesso.gestor && <p role="alert" className={styles.vazio}>O resumo da semana é da diretoria e da gestão.</p>}
      {error && <div role="alert" className={styles.ficha}>
        <p>Não foi possível carregar o resumo.</p>
        <button type="button" className={styles.botao} onClick={() => void mutate()}>Tentar novamente</button>
      </div>}
      {acesso?.gestor && !error && !fichas && <p role="status" className={styles.vazio}>Carregando o resumo…</p>}
      {fichas && <div className={styles.fichas} data-uma={fichas.length === 1}>
        {fichas.map((f) => <FichaDaSemanaCard key={f.area} ficha={f} onVerImagem={() => setImagem(f.area)} />)}
      </div>}
      {fichas && <p className={styles.nota}>
        Entregues e movimento contam a semana escolhida. Abertas, atrasadas e aguardando o cliente são de agora.
        Andar de coluna conta cada card uma vez, mesmo que tenha andado mais.
      </p>}
      {acesso?.gestor && <RelatorioDeSexta />}
      <ImagemDaFicha area={imagem} semana={semana} onFechar={() => setImagem(null)} />
    </main>
  </>
}
