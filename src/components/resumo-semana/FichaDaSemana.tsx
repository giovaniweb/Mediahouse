"use client"

import Link from "next/link"
import { Image as ImageIcon } from "lucide-react"
import type { FichaDaSemana } from "@/lib/resumo-semana"
import { NOME_DA_AREA, comparacao } from "@/lib/resumo-semana-texto"
import { intervaloDaSemana } from "@/lib/semana"
import styles from "./ResumoSemana.module.css"

// As cores das colunas, na ordem do quadro — as mesmas do dashboard.
const CORES = ["#8f93a8", "#7cc4f3", "#8f9bff", "#b39aff", "#f3c57c", "#77dab8", "#ff9baf"]

function Item({ item, selo }: { item: { codigo: string; titulo: string; detalhe: string | null; href: string }; selo?: { texto: string; tom?: string } }) {
  return <Link href={item.href} className={styles.item}>
    <code>{item.codigo}</code>
    <div><strong>{item.titulo}</strong>{item.detalhe && <small>{item.detalhe}</small>}</div>
    {selo && <em data-tom={selo.tom}>{selo.texto}</em>}
  </Link>
}

export function FichaDaSemanaCard({ ficha: f, onVerImagem }: { ficha: FichaDaSemana; onVerImagem?: () => void }) {
  const diff = f.entregues.total - f.entregues.anterior
  const max = Math.max(1, ...f.abertas.colunas.map((c) => c.demandas))
  const espera = f.aguardandoCliente
  return <section className={styles.ficha} aria-labelledby={`ficha-${f.area}`}>
    <div className={styles.fichaTopo}>
      <h2 id={`ficha-${f.area}`}>{NOME_DA_AREA[f.area]}</h2>
      <span>{intervaloDaSemana(f.semana)}</span>
      {onVerImagem && <button type="button" className={`${styles.botao} ${styles.botaoNeutro} ${styles.botaoPequeno}`} onClick={onVerImagem}><ImageIcon size={14} aria-hidden /> Ver imagem</button>}
    </div>

    <div className={styles.destaque}>
      <strong>{f.entregues.total}</strong>
      <div>
        <b>{f.entregues.total === 1 ? "entregue (aprovado)" : "entregues (aprovados)"}</b>
        <span className={styles.chip} data-tom={diff > 0 ? "sobe" : diff < 0 ? "desce" : undefined}>{comparacao(f.entregues.total, f.entregues.anterior)}</span>
        {f.area === "audiovisual" && f.entregues.videos > 0 && <span className={styles.nota}>{f.entregues.videos} {f.entregues.videos === 1 ? "vídeo final" : "vídeos finais"} nos cards entregues</span>}
      </div>
    </div>

    <div className={styles.bloco}>
      <h3>Movimento na semana</h3>
      <div className={styles.grade}>
        <div className={styles.numero}><strong>{f.movimento.criadas}</strong><span>{f.movimento.criadas === 1 ? "criada" : "criadas"}</span></div>
        <div className={styles.numero}><strong>{f.movimento.andaram}</strong><span>andaram de coluna</span></div>
        <div className={styles.numero}><strong>{f.movimento.ajustes}</strong><span>{f.movimento.ajustes === 1 ? "pedido de ajuste" : "pedidos de ajuste"}</span></div>
      </div>
    </div>

    <div className={styles.bloco}>
      <h3>Acumulado</h3>
      <table className={styles.acumulado}>
        <thead><tr><th /><th>Semana</th><th>Mês <small>{intervaloDaSemana(f.acumulado.mes)}</small></th><th>Ano <small>{intervaloDaSemana(f.acumulado.ano)}</small></th></tr></thead>
        <tbody>
          <tr><th>Entregues</th><td>{f.entregues.total}</td><td>{f.acumulado.mes.entregues}</td><td>{f.acumulado.ano.entregues}</td></tr>
          <tr><th>Criadas</th><td>{f.movimento.criadas}</td><td>{f.acumulado.mes.criadas}</td><td>{f.acumulado.ano.criadas}</td></tr>
        </tbody>
      </table>
    </div>

    <div className={styles.bloco}>
      <h3>Abertas agora <small>{f.abertas.total} no total</small></h3>
      <div className={styles.barras}>
        {f.abertas.colunas.map((c, i) => <div key={c.id} className={styles.barra}>
          <span>{c.label}</span>
          <div className={styles.trilho} aria-hidden="true"><i style={{ width: `${c.demandas / max * 100}%`, background: CORES[i % CORES.length] }} /></div>
          <strong>{c.demandas}</strong>
        </div>)}
      </div>
    </div>

    <div className={styles.grade}>
      <div className={styles.numero} data-tom={f.atrasadas ? "alerta" : undefined}><strong>{f.atrasadas}</strong><span>{f.atrasadas === 1 ? "atrasada" : "atrasadas"} agora</span></div>
      <div className={styles.numero} data-tom={espera.total ? "espera" : undefined}><strong>{espera.total}</strong><span>aguardando aprovação do cliente</span></div>
      <div className={styles.numero}><strong>{espera.mediaDias === null ? "—" : espera.mediaDias.toLocaleString("pt-BR")}</strong><span>dias de espera, em média</span></div>
    </div>

    {espera.maisAntigos.length > 0 && <div className={styles.bloco}>
      <h3>Esperando o cliente há mais tempo</h3>
      <div className={styles.lista}>
        {espera.maisAntigos.map((e) => <Item key={e.id} item={{ ...e, detalhe: null }} selo={{ texto: e.detalhe ?? "" }} />)}
      </div>
    </div>}

    {f.gravacoes && <div className={styles.bloco}>
      <h3>Gravações externas <small>{f.gravacoes.feitas} {f.gravacoes.feitas === 1 ? "feita" : "feitas"}{f.gravacoes.proximas !== null && ` · ${f.gravacoes.proximas} nos próximos 7 dias`}</small></h3>
      {f.gravacoes.lista.length
        ? <div className={styles.lista}>{f.gravacoes.lista.map((g) => <Item key={g.id} item={g} selo={g.feita ? { texto: "feita" } : { texto: "próxima", tom: "proxima" }} />)}</div>
        : <p className={styles.vazio}>Nenhuma gravação externa nesta semana.</p>}
    </div>}

    <div className={styles.bloco}>
      <h3>Entregues na semana {f.entregues.total > f.listaEntregues.length && <small>os {f.listaEntregues.length} mais recentes</small>}</h3>
      {f.listaEntregues.length
        ? <div className={styles.lista}>{f.listaEntregues.map((e) => <Item key={e.id} item={e} />)}</div>
        : <p className={styles.vazio}>Nada aprovado nesta semana.</p>}
    </div>
  </section>
}
