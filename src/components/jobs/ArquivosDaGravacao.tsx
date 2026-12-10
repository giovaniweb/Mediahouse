"use client"

import { useRef, useState, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, Circle, Copy, Download, ExternalLink, Film, FolderOpen, Loader2, MinusCircle, Play, Plus, Send, Upload } from "lucide-react"
import { toast } from "sonner"
import { hojeEmSaoPaulo } from "@/lib/datas"
import {
  STATUS_DO_FINAL_DIRETO,
  foiCancelada,
  itensDosArquivos,
  linksColados,
  mesmoLink,
  patchDosBrutos,
  situacaoDaNota,
  statusAoGravarMaterial,
  type ItemDosArquivos,
  type TrocaNoAgora,
  videoNoNuflow,
} from "@/lib/etapas-da-gravacao"
import { paraDownload } from "@/lib/midia-download"
import { linkAntigoParaGuardar, nomeDoVideo, provedorDoVideo, trocadoSai, videosDaGravacao, type VideoParaMostrar } from "@/lib/videos-da-gravacao"
import { MiniaturasDeVideo } from "@/components/video/MiniaturasDeVideo"
import { LightboxDeVideo, type VideoDoLightbox } from "@/components/video/LightboxDeVideo"
import { LIMITE_VIDEO_NA_TELA_MB } from "@/lib/upload-video"
import { cn } from "@/lib/utils"
import surface from "@/components/demandas/DemandSurface.module.css"
import styles from "./FichaDoJob.module.css"
import { TAG_DA_NOTA } from "./etiquetas"
import type { GravacaoDoPasso } from "./PassoDaGravacao"

/**
 * O bloco "Arquivos" da ficha da gravação, na coluna da esquerda.
 *
 * Giovani, 05/11/2026: "colocar os anexar links de arquivos como na interface.
 * ... a aba la embaixo de arquivo pode remover pq vamos subir para cima". É o
 * lugar único de VER e de MANDAR o material: os brutos (link ou arquivo), o
 * vídeo final (arquivo ou link, com tocar, baixar e trocar), as pastas antigas
 * que ainda existirem, a nota fiscal do videomaker e os documentos. Cada linha
 * diz também se chegou, como diziam as "Entregas do videomaker" — que deixaram
 * de ser uma segunda lista da mesma coisa.
 *
 * O que vale desde o 32768df continua: uma linha por coisa (o mesmo link uma
 * vez), dado antigo aparece, e completar o material anda a gravação como no
 * link do convite (statusAoGravarMaterial).
 *
 * Desde 10/12/2026 (Giovani): "selecionar mais de um arquivo de uma vez" — o
 * seletor e o arrastar aceitam vários, cada um sobe com a barra e o erro dele,
 * e "Colar link" aceita vários, um por linha. Cada bruto vira um registro do
 * card (como os vídeos), então "Trocar" deu lugar a "Adicionar mais" e "Tirar".
 * E "estou enviando os arquivos finais": o vídeo final sem os brutos leva a
 * gravação do agendado direto a Para enviar ao cliente (STATUS_DO_FINAL_DIRETO).
 */

type ItemDaFila = { chave: string; nome: string; pct: number; estado: "fila" | "subindo" | "ok" | "erro"; erro?: string }

const LIMITE_BYTES = LIMITE_VIDEO_NA_TELA_MB * 1024 * 1024
/** O seletor pede video/*; no arrastar, o tipo do .mkv pode vir vazio — vale a extensão. */
const ehArquivoDeVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|m4v|mov|avi|webm|mkv)$/i.test(f.name)
const SITUACAO_NA_FILA: Record<ItemDaFila["estado"], string> = { fila: "na fila", subindo: "enviando", ok: "enviado", erro: "não foi" }

const hostDe = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "")
  } catch {
    return url
  }
}

const ICONE_DO_ESTADO: Record<ItemDosArquivos["estado"], ReactNode> = {
  feito: <CheckCircle2 aria-hidden />,
  falta: <Circle aria-hidden />,
  depois: <Circle aria-hidden />,
  pulado: <MinusCircle aria-hidden />,
}

function copiar(texto: string, aviso: string) {
  navigator.clipboard.writeText(texto).then(() => toast.success(aviso), () => toast.error("Não foi possível copiar."))
}

export function ArquivosDaGravacao({
  job,
  podeEditar,
  onSalvar,
  onAvancar,
  onAtualizar,
  onEnviarArquivo,
  onRegistrarVideo,
  onRemoverVideo,
  documentos,
  referencias,
}: {
  job: GravacaoDoPasso
  podeEditar: boolean
  /** Grava campos sem mudar o status. Lança com a frase do servidor. */
  onSalvar: (patch: Record<string, unknown>) => Promise<void>
  /** Grava os campos (se houver) e muda o status. Lança com a frase do servidor. */
  onAvancar: (statusInterno: string, patch?: Record<string, unknown>, extra?: { finalDireto?: boolean }) => Promise<void>
  /** Recarrega o card depois de agir na nota. */
  onAtualizar: () => Promise<unknown> | void
  /** Sobe o arquivo pelo envio de Demandas (lib/upload-video) e devolve o endereço. */
  onEnviarArquivo?: (tipo: "brutos" | "final", file: File, onProgress: (pct: number) => void) => Promise<string>
  /** Registra um link colado como vídeo (ou bruto) do card: vira Arquivo, como o arquivo subido. */
  onRegistrarVideo?: (url: string, tipo?: "final" | "brutos") => Promise<void>
  /** Tira um vídeo (ou bruto) do card: o registro (por id) ou, no link antigo sem registro, o link do card. */
  onRemoverVideo?: (arquivoId: string | null, tipo?: "final" | "brutos") => Promise<void>
  /** Os documentos do card (PDF, Word, planilha), com o "Anexar" deles. */
  documentos?: ReactNode
  /** As referências do pedido, uma por linha. */
  referencias?: string | null
}) {
  const itens = itensDosArquivos(job, hojeEmSaoPaulo())
  const [abertos, setAbertos] = useState<Partial<Record<TrocaNoAgora, boolean>>>({})
  const [portas, setPortas] = useState<Record<TrocaNoAgora, "arquivo" | "link">>({ brutos: "link", video: "arquivo" })
  const [links, setLinks] = useState<Record<TrocaNoAgora, string>>({ brutos: "", video: "" })
  // Quem está mandando agora (arquivos ou links) e a fila de cada linha: um
  // item por arquivo ou link, com a barra e o erro dele.
  const [trabalhando, setTrabalhando] = useState<TrocaNoAgora | null>(null)
  const [fila, setFila] = useState<Record<TrocaNoAgora, ItemDaFila[]>>({ brutos: [], video: [] })
  const [arrastando, setArrastando] = useState<TrocaNoAgora | null>(null)
  // "Estou enviando os arquivos finais": o vídeo final vai sem os brutos.
  const [finalDireto, setFinalDireto] = useState(false)
  const [agindo, setAgindo] = useState<string | null>(null)
  const arquivoRef = useRef<Partial<Record<TrocaNoAgora, HTMLInputElement | null>>>({})
  // Os vídeos do card (lib/videos-da-gravacao): um ou mais. Trocar um deles
  // sobe o novo e tira o registro do trocado; "Adicionar outro vídeo" só soma.
  const videos: VideoParaMostrar[] = videosDaGravacao(job.linkFinal,
    (job.arquivos ?? []).filter((a) => a.tipoArquivo === "final").map((a) => ({
      id: a.id ?? null, url: a.url, originalUrl: a.originalUrl, nomeArquivo: a.nomeArquivo, thumbnailUrl: a.thumbnailUrl,
    })))
  // Os brutos, do mesmo jeito: um ou mais registros, e o link antigo sem registro.
  const brutosDoCard: VideoParaMostrar[] = videosDaGravacao(job.linkBrutos,
    (job.arquivos ?? []).filter((a) => a.tipoArquivo === "bruto").map((a) => ({
      id: a.id ?? null, url: a.url, originalUrl: a.originalUrl, nomeArquivo: a.nomeArquivo, thumbnailUrl: null,
    })))
  const [trocando, setTrocando] = useState<VideoParaMostrar | null>(null)
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<{ videos: VideoDoLightbox[]; inicio: number } | null>(null)
  const ocupado = trabalhando !== null || removendo !== null
  // Com envio na fila (ou o resultado dele na tela), o campo fica aberto: o
  // card recarrega a cada arquivo que entra, e a linha não pode se fechar com
  // os outros ainda subindo ou com o erro de um deles para ler.
  const comFila = (qual: TrocaNoAgora) => trabalhando === qual || fila[qual].length > 0
  const paraLightbox = (lista: VideoParaMostrar[]): VideoDoLightbox[] => lista.map((v, i) => ({
    url: v.url, nome: nomeDoVideo(v, i + 1), thumbnailUrl: v.thumbnailUrl,
    download: provedorDoVideo(v.url) === "nuflow" ? paraDownload(v.originalUrl ?? v.url) : null,
  }))

  const fechar = (qual: TrocaNoAgora) => {
    setAbertos((a) => ({ ...a, [qual]: false }))
    setLinks((l) => ({ ...l, [qual]: "" }))
    setFila((f) => ({ ...f, [qual]: [] }))
    if (qual === "video") {
      setTrocando(null)
      setFinalDireto(false)
    }
  }

  // Trocou um vídeo: o novo já está registrado; sai o registro do trocado (o
  // arquivo continua guardado), menos quando o novo é o mesmo vídeo. O link
  // antigo sem registro sai sozinho, porque o linkFinal passou a ser o novo.
  async function tirarOTrocado(novo: string) {
    if (onRemoverVideo && trocadoSai(trocando, novo)) await onRemoverVideo(trocando.id)
  }

  // Somou um vídeo a um link antigo sem registro: o antigo vira registro antes,
  // para não sumir quando o linkFinal passar a ser o novo.
  // Com os brutos é igual: somar um bruto ao link antigo sem registro guarda o
  // antigo antes, porque o linkBrutos passa a ser o novo.
  async function guardarOLinkAntigo(qual: TrocaNoAgora = "video") {
    const antigo = qual === "video" ? linkAntigoParaGuardar(videos, trocando) : linkAntigoParaGuardar(brutosDoCard, null)
    if (antigo && onRegistrarVideo) await onRegistrarVideo(antigo, qual === "video" ? "final" : "brutos")
  }

  async function removerVideo(v: VideoParaMostrar, qual: TrocaNoAgora = "video") {
    if (!onRemoverVideo) return
    const nome = qual === "video" ? nomeDoVideo(v) : (v.nomeArquivo ?? hostDe(v.url))
    if (!confirm(`Tirar "${nome}" do card? O arquivo continua guardado.`)) return
    setRemovendo(v.id ?? v.url)
    try {
      await onRemoverVideo(v.id ?? null, qual === "video" ? "final" : "brutos")
      toast.success(qual === "video" ? "Vídeo tirado do card." : "Bruto tirado do card.")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível tirar o vídeo.")
    } finally {
      setRemovendo(null)
    }
  }

  // O link ou o arquivo que completa o material anda a gravação junto, como
  // na entrega pelo link do convite. Fora do material, só grava.
  async function gravar(qual: TrocaNoAgora, patch: { linkBrutos?: string; linkFinal?: string }, jaGravado: Partial<typeof patch> = {}) {
    const status = statusAoGravarMaterial(job, patch)
    const resto = Object.fromEntries(Object.entries(patch).filter(([k]) => !(k in jaGravado)))
    const temResto = Object.keys(resto).length > 0
    if (status) await onAvancar(status, temResto ? resto : undefined)
    else if (temResto) await onSalvar(resto)
    return !!status
  }

  const marcar = (qual: TrocaNoAgora, chave: string, mudanca: Partial<ItemDaFila>) =>
    setFila((f) => ({ ...f, [qual]: f[qual].map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)) }))

  /**
   * Depois que os arquivos ou links entraram: o vídeo final direto leva a
   * gravação a Para enviar ao cliente; senão, a regra de sempre (completar o
   * material anda a gravação). O último que entrou é o link do card.
   */
  async function concluir(qual: TrocaNoAgora, ultimo: string, direto: boolean): Promise<boolean> {
    if (direto) {
      await onAvancar(STATUS_DO_FINAL_DIRETO, undefined, { finalDireto: true })
      return true
    }
    // O registro já gravou o link; sem edição, o vídeo final segue os brutos.
    const patch = qual === "brutos" ? patchDosBrutos(job, ultimo) : { linkFinal: ultimo }
    const andou = await gravar(qual, patch, qual === "brutos" ? { linkBrutos: ultimo } : { linkFinal: ultimo })
    if (qual === "video") await tirarOTrocado(ultimo)
    return andou
  }

  const avisoDoFim = (qual: TrocaNoAgora, n: number, direto: boolean) =>
    direto ? "Vídeo final enviado direto. A gravação foi para Para enviar ao cliente."
    : qual === "brutos" ? (n > 1 ? `${n} brutos enviados.` : "Brutos enviados.")
    : n > 1 ? `${n} vídeos enviados.` : "Vídeo final enviado."

  // O vídeo já subiu (a edição é do videomaker e ele mandou só o vídeo): a
  // gestão diz que é o final e a gravação anda sem os brutos.
  async function pularOsBrutos() {
    if (!confirm("Seguir sem os brutos? A gravação vai para Para enviar ao cliente, e os brutos ficam como pulados.")) return
    setTrabalhando("video")
    try {
      await onAvancar(STATUS_DO_FINAL_DIRETO, undefined, { finalDireto: true })
      toast.success(avisoDoFim("video", 1, true))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível seguir sem os brutos.")
    } finally {
      setTrabalhando(null)
    }
  }

  // Vários links, um por linha. Cada um vira um registro do card; um link que
  // falha fica na lista com o erro dele, e os outros entram.
  async function salvarLinks(qual: TrocaNoAgora) {
    const { validos, invalidos } = linksColados(links[qual])
    if (invalidos.length) return void toast.error(`Cada linha precisa ser um link que comece com https:// — confira: ${invalidos[0]}`)
    if (!validos.length) return void toast.error("Cole um link que comece com https://")
    if (qual === "video" && trocando && validos.length > 1) return void toast.error("Para trocar um vídeo, cole um link só.")
    const direto = qual === "video" && finalDireto
    const itens = validos.map((url, i): ItemDaFila => ({ chave: `${i}-${url}`, nome: url, pct: 0, estado: "fila" }))
    setFila((f) => ({ ...f, [qual]: itens }))
    setTrabalhando(qual)
    let ultimo: string | null = null
    let deu = 0
    try {
      if (onRegistrarVideo) await guardarOLinkAntigo(qual)
      for (const item of itens) {
        marcar(qual, item.chave, { estado: "subindo" })
        try {
          if (onRegistrarVideo) await onRegistrarVideo(item.nome, qual === "video" ? "final" : "brutos")
          marcar(qual, item.chave, { estado: "ok", pct: 100 })
          ultimo = item.nome
          deu++
        } catch (e) {
          marcar(qual, item.chave, { estado: "erro", erro: e instanceof Error ? e.message : "Não foi possível salvar o link." })
        }
      }
      if (!onRegistrarVideo) {
        // Sem o registro (não acontece na ficha): só o último link, no campo.
        ultimo = validos[validos.length - 1]
        deu = 1
      }
      if (ultimo) {
        const andou = await concluir(qual, ultimo, direto)
        if (!andou || direto) toast.success(direto ? avisoDoFim(qual, deu, true) : qual === "brutos" ? (deu > 1 ? `${deu} links dos brutos salvos.` : "Link dos brutos salvo.") : (deu > 1 ? `${deu} links de vídeo salvos.` : "Link do vídeo salvo."))
        if (deu === itens.length) fechar(qual)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o link.")
    } finally {
      setTrabalhando(null)
    }
  }

  // Vários arquivos, um depois do outro (o envio é grande e a banda é uma só).
  // Cada um tem a barra e o erro dele; o limite de 490 MB vale por arquivo.
  async function enviarArquivos(qual: TrocaNoAgora, escolhidos: File[]) {
    if (!onEnviarArquivo || !escolhidos.length) return
    const arquivos = qual === "video" && trocando ? escolhidos.slice(0, 1) : escolhidos
    const direto = qual === "video" && finalDireto
    const itens = arquivos.map((f, i): ItemDaFila => {
      const grande = f.size > LIMITE_BYTES
      return {
        chave: `${i}-${f.name}-${f.size}`, nome: f.name, pct: 0,
        estado: grande ? "erro" : "fila",
        erro: grande ? `Arquivo muito grande (${(f.size / (1024 * 1024)).toFixed(0)} MB). Limite: ${LIMITE_VIDEO_NA_TELA_MB} MB por arquivo.` : undefined,
      }
    })
    setFila((f) => ({ ...f, [qual]: itens }))
    setTrabalhando(qual)
    let ultimo: string | null = null
    let deu = 0
    try {
      await guardarOLinkAntigo(qual)
      for (const [i, item] of itens.entries()) {
        if (item.estado === "erro") continue
        marcar(qual, item.chave, { estado: "subindo" })
        try {
          const url = await onEnviarArquivo(qual === "brutos" ? "brutos" : "final", arquivos[i], (pct) => marcar(qual, item.chave, { pct }))
          marcar(qual, item.chave, { estado: "ok", pct: 100 })
          ultimo = url
          deu++
        } catch (e) {
          marcar(qual, item.chave, { estado: "erro", erro: e instanceof Error ? e.message : "Não foi possível enviar o arquivo." })
        }
      }
      if (ultimo) {
        const andou = await concluir(qual, ultimo, direto)
        if (!andou || direto) toast.success(avisoDoFim(qual, deu, direto))
        if (deu === itens.length) fechar(qual)
      } else if (itens.length > 1) {
        toast.error("Nenhum arquivo foi enviado. Veja o motivo de cada um.")
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar o arquivo.")
    } finally {
      setTrabalhando(null)
      const input = arquivoRef.current[qual]
      if (input) input.value = ""
    }
  }

  // ── A nota fiscal do videomaker ────────────────────────────────────────────
  const nota = job.videomaker ? situacaoDaNota(job) : null
  const tokenNota = job.notasFiscais?.find((n) => n.token && n.status === "pendente")?.token ?? job.notasFiscais?.find((n) => n.token)?.token
  const linkDaNota = tokenNota ? `${typeof window === "undefined" ? "" : window.location.origin}/nf-upload/${tokenNota}` : null
  const arquivoDaNota = job.custos?.find((c) => c.notaFiscalUrl)?.notaFiscalUrl ?? job.notasFiscais?.find((n) => n.url)?.url ?? null

  // Nota recebida → cadastrada para pagamento → paga (Giovani, 12/11/2026:
  // "cadastrada para pagamento" substitui o "enviar para compras").
  async function agirNaNota(acao: "marcar_cadastrada" | "marcar_paga") {
    setAgindo(acao)
    try {
      const res = await fetch(`/api/jobs/${job.id}/nota`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao }),
      })
      const json = await res.json().catch(() => ({})) as { mensagem?: string; error?: string }
      if (!res.ok) {
        toast.error(json.error ?? "Não foi possível concluir.")
        return
      }
      toast.success(json.mensagem ?? "Feito.")
      await onAtualizar()
    } catch {
      toast.error("Sem conexão. Tente de novo.")
    } finally {
      setAgindo(null)
    }
  }

  async function enviarKit() {
    setAgindo("kit")
    try {
      const r = await fetch(`/api/jobs/${job.id}/kit`, { method: "POST" })
      const json = await r.json().catch(() => ({})) as { mensagem?: string; error?: string }
      if (!r.ok) toast.error(json.error ?? "Não foi possível enviar.")
      else toast.success(json.mensagem ?? "Enviado.")
    } catch {
      toast.error("Sem conexão. Tente de novo.")
    } finally {
      setAgindo(null)
    }
  }

  const botaoNota = (acao: "marcar_cadastrada" | "marcar_paga", rotulo: string, principal: boolean) => (
    <button type="button" className={principal ? surface.btnPrimary : surface.btn} onClick={() => void agirNaNota(acao)} disabled={agindo !== null}>
      {agindo === acao ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : null}
      {rotulo}
    </button>
  )
  const baixarNota = arquivoDaNota && (
    <a className={surface.btn} href={arquivoDaNota} target="_blank" rel="noopener noreferrer"><Download className="w-3.5 h-3.5" aria-hidden />Baixar nota</a>
  )

  // ── As linhas ──────────────────────────────────────────────────────────────
  const oQueChegou = (item: ItemDosArquivos) => {
    const m = item.midia!
    const nome = m.nomeArquivo ?? (m.noNuflow ? "Arquivo enviado" : hostDe(m.url))
    const detalhe = m.antigo ? `pasta antiga · ${hostDe(m.url)}` : m.noNuflow ? "subido no NuFlow" : m.nomeArquivo ? hostDe(m.url) : "link"
    return (
      <div className={cn(surface.fileRow, "w-full")}>
        <span className={surface.fileBadge}>{m.toca ? <Film className="w-4 h-4" aria-hidden /> : <FolderOpen className="w-4 h-4" aria-hidden />}</span>
        <span className={surface.fileName}>
          <span title={m.url}>{nome}</span>
          <span>{detalhe}</span>
        </span>
        <span className={surface.fileActions}>
          {m.toca && (
            <button type="button" onClick={() => setLightbox({ videos: paraLightbox([{ id: null, url: m.url, originalUrl: m.originalUrl, nomeArquivo: m.nomeArquivo }]), inicio: 0 })} title="Tocar" aria-label={`Tocar ${item.rotulo}`} className={surface.iconBtn}><Play aria-hidden /></button>
          )}
          {m.noNuflow && (
            <a href={paraDownload(m.originalUrl ?? m.url) ?? m.url} target="_blank" rel="noopener noreferrer"
              title={m.originalUrl ? "Baixar original" : "Baixar"} aria-label={`Baixar ${item.rotulo}`} className={surface.iconBtn}><Download aria-hidden /></a>
          )}
          <a href={m.url} target="_blank" rel="noopener noreferrer" title="Abrir" aria-label={`Abrir ${item.rotulo}`} className={surface.iconBtn}><ExternalLink aria-hidden /></a>
        </span>
      </div>
    )
  }

  // A lista do que está subindo (ou subiu, ou falhou), um por arquivo ou link.
  const listaDaFila = (qual: TrocaNoAgora) => fila[qual].length > 0 && (
    <ul className={styles.fila} aria-label="Envios" aria-live="polite">
      {fila[qual].map((i) => (
        <li key={i.chave} className={styles.filaItem} data-estado={i.estado}>
          <div className={styles.filaTopo}>
            <span className={styles.filaNome} title={i.nome}>
              {i.estado === "ok" ? <CheckCircle2 aria-hidden /> : i.estado === "erro" ? <AlertCircle aria-hidden /> : i.estado === "subindo" ? <Loader2 className="animate-spin" aria-hidden /> : <Circle aria-hidden />}
              <span className="truncate">{i.nome}</span>
            </span>
            <span className={styles.filaSituacao}>{i.estado === "subindo" && i.pct > 0 ? `${i.pct}%` : SITUACAO_NA_FILA[i.estado]}</span>
          </div>
          {(i.estado === "subindo" || i.estado === "fila") && (
            <div className={styles.barra} role="progressbar" aria-label={`Envio de ${i.nome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={i.pct}>
              <span style={{ width: `${i.pct}%` }} />
            </div>
          )}
          {i.erro && <span className={styles.filaErro}>{i.erro}</span>}
        </li>
      ))}
    </ul>
  )

  // "Enviar arquivo" | "Colar link": as abas da janela de envio de Demandas.
  const campoDeEnvio = (item: ItemDosArquivos) => {
    const qual = item.qual
    const porta = onEnviarArquivo ? portas[qual] : "link"
    const aqui = trabalhando === qual
    // Trocar um vídeo é um por um; adicionar, quantos quiser.
    const varios = !(qual === "video" && trocando)
    const podeCancelar = !!item.midia || !item.agora || (qual === "video" && finalDireto)
    const rotuloLink = qual === "brutos" ? "Links dos brutos (drive)" : "Links do vídeo final"
    return (
      <div className={styles.anexar}>
        {qual === "video" && item.finalDireto && !trocando && (
          <label className={styles.finalDireto}>
            <input type="checkbox" checked={finalDireto} disabled={ocupado} onChange={(e) => setFinalDireto(e.target.checked)} />
            <span>
              <strong>Estou enviando os arquivos finais, sem os brutos.</strong>{" "}
              Os brutos ficam como pulados e a gravação vai direto para Para enviar ao cliente.
            </span>
          </label>
        )}
        {onEnviarArquivo && (
          <div className={surface.segmented} style={{ margin: 0 }}>
            <button type="button" aria-pressed={porta === "arquivo"} disabled={ocupado} onClick={() => setPortas((p) => ({ ...p, [qual]: "arquivo" }))}>Enviar arquivo</button>
            <button type="button" aria-pressed={porta === "link"} disabled={ocupado} onClick={() => setPortas((p) => ({ ...p, [qual]: "link" }))}>Colar link</button>
          </div>
        )}
        {porta === "arquivo" ? (
          <>
            <input
              ref={(el) => { arquivoRef.current[qual] = el }}
              type="file"
              accept="video/*"
              multiple={varios}
              className="hidden"
              aria-label={`Arquivo: ${item.rotulo}`}
              onChange={(e) => void enviarArquivos(qual, Array.from(e.target.files ?? []))}
            />
            {!aqui && (
              <button
                type="button"
                className={cn(surface.dropzone, arrastando === qual && styles.arrastando)}
                onClick={() => arquivoRef.current[qual]?.click()}
                disabled={ocupado}
                onDragOver={(e) => { if (ocupado) return; e.preventDefault(); setArrastando(qual) }}
                onDragLeave={() => setArrastando(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  setArrastando(null)
                  if (ocupado) return
                  const soltos = Array.from(e.dataTransfer.files)
                  const videosSoltos = soltos.filter(ehArquivoDeVideo)
                  if (videosSoltos.length < soltos.length) toast.error("Só vídeo entra aqui: mp4, mov, avi, webm ou mkv.")
                  void enviarArquivos(qual, varios ? videosSoltos : videosSoltos.slice(0, 1))
                }}
              >
                <Upload className="w-5 h-5" aria-hidden />
                <span>{varios ? "Escolher ou arrastar arquivos" : "Escolher arquivo"}</span>
                <span className={surface.hint}>mp4, mov, avi, webm · até {LIMITE_VIDEO_NA_TELA_MB} MB {varios ? "cada · pode ser mais de um" : ""}</span>
              </button>
            )}
          </>
        ) : (
          <div className="flex w-full flex-col gap-2">
            <textarea
              className={cn(surface.input, styles.linksColados)}
              rows={varios ? 3 : 1}
              aria-label={rotuloLink}
              placeholder={varios ? `${rotuloLink}, um por linha` : "Link do vídeo final"}
              value={links[qual]}
              disabled={aqui}
              onChange={(e) => setLinks((l) => ({ ...l, [qual]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !varios)) { e.preventDefault(); void salvarLinks(qual) } }}
            />
            <div className="flex justify-end">
              <button type="button" className={surface.btnPrimary} onClick={() => void salvarLinks(qual)} disabled={ocupado || !links[qual].trim()}>
                {aqui ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : null}Salvar
              </button>
            </div>
          </div>
        )}
        {listaDaFila(qual)}
        {podeCancelar && !aqui && (
          <button type="button" className={surface.linkBtn} onClick={() => fechar(qual)} disabled={ocupado}>Cancelar</button>
        )}
      </div>
    )
  }

  // Os brutos que chegaram, um por linha: abrir, baixar o subido e tirar.
  const linhaDoBruto = (b: VideoParaMostrar, item: ItemDosArquivos, mandar: boolean, sozinho: boolean) => {
    const noNuflow = videoNoNuflow(b.url)
    const nome = b.nomeArquivo?.trim() || (noNuflow ? "Arquivo enviado" : hostDe(b.url))
    const detalhe = noNuflow ? "subido no NuFlow" : b.nomeArquivo ? hostDe(b.url) : "link"
    // Sem edição, os brutos são o vídeo final: o que é o link final toca.
    const toca = item.rotulo === "Brutos e vídeo final" && mesmoLink(b.url, job.linkFinal)
    // Um só: o nome da linha ("Abrir Brutos"); vários: o de cada arquivo.
    const rotulo = sozinho ? item.rotulo : nome
    return (
      <div key={b.id ?? b.url} className={cn(surface.fileRow, "w-full")}>
        <span className={surface.fileBadge}>{toca ? <Film className="w-4 h-4" aria-hidden /> : <FolderOpen className="w-4 h-4" aria-hidden />}</span>
        <span className={surface.fileName}>
          <span title={b.url}>{nome}</span>
          <span>{detalhe}</span>
        </span>
        <span className={surface.fileActions}>
          {toca && (
            <button type="button" onClick={() => setLightbox({ videos: paraLightbox([b]), inicio: 0 })} title="Tocar" aria-label={`Tocar ${rotulo}`} className={surface.iconBtn}><Play aria-hidden /></button>
          )}
          {noNuflow && (
            <a href={paraDownload(b.originalUrl ?? b.url) ?? b.url} target="_blank" rel="noopener noreferrer"
              title={b.originalUrl ? "Baixar original" : "Baixar"} aria-label={`Baixar ${rotulo}`} className={surface.iconBtn}><Download aria-hidden /></a>
          )}
          <a href={b.url} target="_blank" rel="noopener noreferrer" title="Abrir" aria-label={`Abrir ${rotulo}`} className={surface.iconBtn}><ExternalLink aria-hidden /></a>
          {mandar && onRemoverVideo && !toca && (
            <button type="button" className={surface.linkBtn} data-perigo disabled={ocupado} onClick={() => void removerVideo(b, "brutos")}>
              {removendo === (b.id ?? b.url) ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : null}Tirar
            </button>
          )}
        </span>
      </div>
    )
  }

  // A linha do vídeo final: uma miniatura por vídeo (Giovani, 05/11/2026), o
  // play abre o lightbox; embaixo de cada uma, baixar, trocar e tirar.
  const linhaDosVideos = (item: ItemDosArquivos) => {
    const mandar = podeEditar && item.podeMandar
    const campoAberto = (mandar && abertos.video) || comFila("video")
    const situacao = videos.length > 1 ? `${videos.length} vídeos` : item.situacao
    return (
      <li key="video" className={styles.itemArquivo} data-estado={item.estado}>
        <div className={styles.itemTopo}>
          <span className={styles.entregaRotulo}>{ICONE_DO_ESTADO[item.estado]}{videos.length > 1 ? (item.rotulo === "Vídeo pronto" ? "Vídeos prontos" : "Vídeos finais") : item.rotulo}</span>
          <span className={surface.hint}>{situacao}</span>
        </div>
        <MiniaturasDeVideo
          videos={videos}
          onAbrir={(i) => setLightbox({ videos: paraLightbox(videos), inicio: i })}
          acoes={(v) => (
            <>
              {provedorDoVideo(v.url) === "nuflow" && (
                <a className={surface.linkBtn} href={paraDownload(v.originalUrl ?? v.url) ?? v.url} target="_blank" rel="noopener noreferrer">Baixar</a>
              )}
              {mandar && (
                <button type="button" className={surface.linkBtn} disabled={ocupado}
                  onClick={() => { setTrocando(v); setAbertos((a) => ({ ...a, video: true })) }}>Trocar</button>
              )}
              {mandar && onRemoverVideo && (
                <button type="button" className={surface.linkBtn} data-perigo disabled={ocupado} onClick={() => void removerVideo(v)}>
                  {removendo === (v.id ?? v.url) ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : null}Tirar
                </button>
              )}
            </>
          )}
        />
        {/* O vídeo já está no card e os brutos não vieram: dá para dizer que ele é o final. */}
        {podeEditar && item.finalDireto && !campoAberto && (
          <button type="button" className={cn(surface.linkBtn, "self-start")} disabled={ocupado} onClick={() => void pularOsBrutos()}>
            {trabalhando === "video" ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : null}Este já é o final: pular os brutos
          </button>
        )}
        {campoAberto ? (
          <>
            <span className={surface.hint}>{trocando ? `Trocar “${nomeDoVideo(trocando)}”: o novo entra no lugar dele.` : "Outro vídeo: os que já estão continuam."}</span>
            {campoDeEnvio({ ...item, midia: item.midia, agora: false })}
          </>
        ) : mandar && (
          <button type="button" className={surface.linkBtn} disabled={ocupado} onClick={() => { setTrocando(null); setAbertos((a) => ({ ...a, video: true })) }}>
            <Plus className="w-3.5 h-3.5" aria-hidden />Adicionar outro vídeo
          </button>
        )}
      </li>
    )
  }

  const linha = (item: ItemDosArquivos) => {
    if (item.qual === "video" && !item.midia?.antigo && videos.length > 0) return linhaDosVideos(item)
    const mandar = podeEditar && item.podeMandar
    // O vídeo final direto abre a linha do vídeo mesmo antes da edição.
    const direto = podeEditar && !!item.finalDireto && item.qual === "video"
    const campoAberto = (mandar && (abertos[item.qual] || (item.agora && !item.midia))) || (direto && !!abertos.video) || comFila(item.qual)
    // Os brutos que chegaram, todos (cada envio vira um registro do card).
    const brutos = item.qual === "brutos" && !item.midia?.antigo ? brutosDoCard : []
    const situacao = brutos.length > 1 ? `${brutos.length} arquivos` : item.situacao
    return (
      <li key={`${item.qual}-${item.rotulo}`} className={styles.itemArquivo} data-estado={item.estado}>
        <div className={styles.itemTopo}>
          <span className={styles.entregaRotulo}>{ICONE_DO_ESTADO[item.estado]}{item.rotulo}</span>
          <span className="flex items-center gap-3">
            <span className={surface.hint}>{situacao}</span>
            {mandar && !campoAberto && (
              <button type="button" className={surface.linkBtn} onClick={() => setAbertos((a) => ({ ...a, [item.qual]: true }))} disabled={ocupado}>
                {item.midia ? "Adicionar mais" : "Adicionar"}
              </button>
            )}
          </span>
        </div>
        {brutos.length > 0 ? brutos.map((b) => linhaDoBruto(b, item, mandar, brutos.length === 1)) : item.midia && oQueChegou(item)}
        {direto && !campoAberto && (
          <button type="button" className={cn(surface.linkBtn, "self-start")} disabled={ocupado}
            onClick={() => { setTrocando(null); setFinalDireto(true); setAbertos((a) => ({ ...a, video: true })) }}>
            <Upload className="w-3.5 h-3.5" aria-hidden />Enviar o vídeo final direto, sem os brutos
          </button>
        )}
        {campoAberto && campoDeEnvio(item)}
      </li>
    )
  }

  const cancelada = foiCancelada(job)
  const refs = (referencias ?? "").split("\n").map((r) => r.trim()).filter(Boolean)

  return (
    <section className={styles.entregas} aria-label="Arquivos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={styles.rotulo}>Arquivos</span>
        {/* O guia, as referências e a colinha do kit, no WhatsApp dele. */}
        {podeEditar && job.videomaker && !cancelada && (
          <button type="button" className={surface.linkBtn} onClick={() => void enviarKit()} disabled={agindo !== null}>
            {agindo === "kit" ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <Send className="w-3.5 h-3.5" aria-hidden />}
            Enviar instruções e referências
          </button>
        )}
      </div>

      <ul className={styles.listaEntregas}>
        {itens.map(linha)}
        {job.videomaker && (
          <li className={styles.itemArquivo} data-estado={nota?.etapa === "paga" || nota?.etapa === "compras" || nota?.etapa === "recebida" ? "feito" : nota ? "falta" : "depois"}>
            <div className={styles.itemTopo}>
              <span className={styles.entregaRotulo}>{nota && nota.etapa !== "falta" && nota.etapa !== "contestada" ? <CheckCircle2 aria-hidden /> : <Circle aria-hidden />}Nota fiscal</span>
              <span className={nota ? TAG_DA_NOTA[nota.tom] : surface.hint}>{nota ? nota.texto : "depois do material"}</span>
            </div>
            {(nota?.etapa === "falta" || nota?.etapa === "contestada") && linkDaNota && (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={surface.linkBtn} onClick={() => copiar(linkDaNota, "Link da nota copiado — mande para o videomaker")}>Copiar link da nota <Copy className="w-3.5 h-3.5" aria-hidden /></button>
                <a className={surface.linkBtn} href={linkDaNota} target="_blank" rel="noopener noreferrer">Anexar a nota por ele <ExternalLink className="w-3.5 h-3.5" aria-hidden /></a>
              </div>
            )}
            {nota?.etapa === "recebida" && (
              <>
                <div className="flex flex-wrap gap-2">
                  {botaoNota("marcar_cadastrada", "Cadastrada para pagamento", true)}
                  {baixarNota}
                </div>
                <span className={surface.hint}>Marque quando a nota estiver cadastrada no sistema de pagamento. O videomaker é avisado.</span>
              </>
            )}
            {nota?.etapa === "compras" && (
              <div className="flex flex-wrap gap-2">
                {botaoNota("marcar_paga", "Marcar nota como paga", true)}
                {baixarNota}
              </div>
            )}
          </li>
        )}
      </ul>

      {documentos && <div className={styles.documentos}>{documentos}</div>}

      {lightbox && <LightboxDeVideo videos={lightbox.videos} inicio={lightbox.inicio} onFechar={() => setLightbox(null)} />}

      {refs.length > 0 && (
        <div className={styles.documentos}>
          <p className={surface.subTitle}>Referências</p>
          <div className="space-y-1.5">
            {refs.map((url, i) => (
              <a key={i} href={url} target="_blank" rel="noopener noreferrer" className={cn(surface.linkBtn, "max-w-full")}>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden /> <span className="truncate">{url}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
