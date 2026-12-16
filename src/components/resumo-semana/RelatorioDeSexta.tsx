"use client"

// Painel "Relatório de sexta" da página do resumo: se o envio está ligado e,
// por departamento, quem recebe a imagem às 17h de sexta. A gestão marca as
// pessoas; sem ninguém marcado vale o padrão (admin e gestores da área).

import { useEffect, useState } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Send } from "lucide-react"
import { fetcher } from "@/lib/fetcher"
import { NOME_DA_AREA } from "@/lib/resumo-semana-texto"
import type { AreaDoResumo } from "@/lib/resumo-semana"
import styles from "./ResumoSemana.module.css"

type Pessoa = { usuarioId: string; nome: string; temTelefone: boolean }
type Resposta = {
  ligado: boolean
  areas: { area: AreaDoResumo; escolhidos: boolean; pessoas: Pessoa[] }[]
  candidatos: (Pessoa & { papel: string })[]
}

function Departamento({ area, dados, candidatos, salvo }: { area: AreaDoResumo; dados: Resposta["areas"][number]; candidatos: Resposta["candidatos"]; salvo: () => void }) {
  const inicial = dados.escolhidos ? dados.pessoas.map((p) => p.usuarioId) : []
  const [marcados, setMarcados] = useState<string[]>(inicial)
  const [salvando, setSalvando] = useState(false)
  const chaveInicial = inicial.join(",")
  useEffect(() => { setMarcados(chaveInicial ? chaveInicial.split(",") : []) }, [chaveInicial])
  const mudou = [...marcados].sort().join(",") !== [...inicial].sort().join(",")

  async function salvar() {
    setSalvando(true)
    try {
      const r = await fetch("/api/resumo-semana/destinatarios", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ area, usuarioIds: marcados }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? "Não foi possível salvar")
      toast.success(`Destinatários do ${NOME_DA_AREA[area]} salvos.`)
      salvo()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar")
    } finally { setSalvando(false) }
  }

  return <div className={styles.departamento}>
    <h3>{NOME_DA_AREA[area]}</h3>
    <p className={styles.nota}>
      {dados.pessoas.length === 0
        ? "Ninguém recebe: não há admin nem gestor ativo na área."
        : `${dados.escolhidos ? "Recebe" : "Sem escolha, recebe o padrão"}: ${dados.pessoas.map((p) => p.nome + (p.temTelefone ? "" : " (sem WhatsApp)")).join(", ")}.`}
    </p>
    <fieldset className={styles.escolha}>
      <legend className="sr-only">Quem recebe o {NOME_DA_AREA[area]}</legend>
      {candidatos.map((c) => <label key={c.usuarioId}>
        <input
          type="checkbox" checked={marcados.includes(c.usuarioId)}
          onChange={(e) => setMarcados((m) => e.target.checked ? [...m, c.usuarioId] : m.filter((id) => id !== c.usuarioId))}
        />
        <span>{c.nome}</span>
        {!c.temTelefone && <small>sem WhatsApp</small>}
      </label>)}
    </fieldset>
    <div className={styles.acoesDepartamento}>
      <button type="button" className={styles.botao} onClick={salvar} disabled={!mudou || salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
      {marcados.length === 0 && dados.escolhidos && <small className={styles.nota}>Sem ninguém marcado, volta ao padrão.</small>}
    </div>
  </div>
}

export function RelatorioDeSexta() {
  const { data, error, mutate } = useSWR<Resposta>("/api/resumo-semana/destinatarios", fetcher)
  if (error) return null
  return <section className={`${styles.ficha} ${styles.naoImprime}`} aria-labelledby="relatorio-sexta">
    <div className={styles.fichaTopo}>
      <h2 id="relatorio-sexta"><Send size={16} aria-hidden /> Relatório de sexta</h2>
      {data && <span className={styles.chip} data-tom={data.ligado ? "sobe" : undefined}>{data.ligado ? "Ligado" : "Desligado"}</span>}
    </div>
    <p className={styles.nota}>
      Toda sexta às 17h (São Paulo), cada pessoa marcada recebe pelo WhatsApp a imagem da ficha do seu departamento, a mesma do botão “Ver imagem”.
      {data && !data.ligado && " O envio está desligado: quem liga é a administração da plataforma, no módulo “Relatório de sexta”. Dá para deixar as pessoas escolhidas antes."}
    </p>
    {!data && <p role="status" className={styles.vazio}>Carregando…</p>}
    {data && <div className={styles.departamentos}>
      {data.areas.map((a) => <Departamento key={a.area} area={a.area} dados={a} candidatos={data.candidatos} salvo={() => void mutate()} />)}
    </div>}
  </section>
}
