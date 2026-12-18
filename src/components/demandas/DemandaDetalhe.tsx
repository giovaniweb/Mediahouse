"use client"

import { useDetailPresentation } from "./useDetailPresentation"
import surface from "./DemandSurface.module.css"
import { useState, useEffect, useRef, type ReactNode } from "react"
import { FaixaEspelho, type EspelhoDoCard } from "./TagEspelho"
import { EspelhoSecao } from "./EspelhoSecao"
import { QuemVaiFazer } from "@/components/espelho/QuemVaiFazer"
import { AcoesDoExecutor } from "@/components/espelho/AcoesDoExecutor"
import useSWR from "swr"
import { useRouter, useSearchParams } from "next/navigation"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Header } from "@/components/layout/Header"
import { InlineEdit } from "./InlineEdit"
import { ArteViewer } from "@/components/aprovacao/ArteViewer"
import { enviarVideo } from "@/lib/upload-video"
import { paraDownload } from "@/lib/midia-download"
import { AprovacaoEntrega } from "@/components/aprovacao/AprovacaoEntrega"
import { TextoComMomentos, irPara } from "@/components/aprovacao/Momentos"
import { ajusteEmAberto } from "@/lib/ajuste-da-entrega"
import {
  ArrowLeft, Calendar, Clock, ExternalLink, MessageCircle, Send, User,
  Video, Link2, CheckCircle2, Copy, Check, Pencil, Save, X, XCircle,
  AlertTriangle, RefreshCw, UserCheck, Clapperboard, Film, Trash2, Package, Upload, Loader2, Play, FolderOpen,
  CalendarRange, ArrowUpRight, FileText, Download, Eye, ArrowRightLeft, ArrowRight,
  Maximize2, Minimize2, Inbox, MapPin,
} from "lucide-react"
import Link from "next/link"
import {
  ABA_DA_ACAO,
  ABA_LABEL,
  LUGAR_LABEL,
  PODE_ENVIAR_PARA_APROVACAO,
  abaInicial,
  abasDoDetalhe,
  type AbaDoDetalhe,
  type LugarDaAcao,
  captacaoIniciada,
  ehSolicitacaoDeCobertura,
  proximaAcao,
  responsavelAtual,
  rotuloDeEvento,
} from "@/lib/job-fase"
import { AcoesVideomaker } from "@/components/jobs/AcoesVideomaker"
import { TransferirParaDemandas } from "@/components/jobs/TransferirParaDemandas"
import { FichaDoJob } from "@/components/jobs/FichaDoJob"
import { EnviarParaWhatsapp } from "@/components/demandas/EnviarParaWhatsapp"
import { CobrancaQuemPediu } from "@/components/demandas/CobrancaQuemPediu"
import { EscolhaComBusca } from "@/components/ui/EscolhaComBusca"
import { LightboxDeVideo } from "@/components/video/LightboxDeVideo"
import { nomeDoVideo, provedorDoVideo } from "@/lib/videos-da-gravacao"
import type { GrupoDaLista } from "@/lib/busca-na-lista"
import { diaComHorarioMantido, diaDoCampo } from "@/lib/ficha-do-job"
import { ROTULO_DA_ETAPA, acaoDaGravacao, etapaDaGravacao, rotuloDoTipoDeGravacao, vezNaGravacao } from "@/lib/etapas-da-gravacao"
import { cn } from "@/lib/utils"
import { ScoreRede } from "@/components/rede/ScoreRede"
import type { ScoreRede as Score } from "@/lib/rede-score"
import { toast } from "sonner"
import { ChecklistSection } from "@/components/demandas/ChecklistSection"
import { Comentarios } from "@/components/demandas/Comentarios"
import { Briefing } from "@/components/demandas/Briefing"
import { MarcarPostado } from "@/components/demandas/MarcarPostado"
import { EVENTO_EDICAO, eventoDescritoPelaObservacao } from "@/lib/status"
import { enviarDocumento, documentoMuitoGrande, ACCEPT_DOCUMENTOS } from "@/lib/upload-documento"
import { erroDaResposta, mensagemDeErro } from "@/lib/erro-cliente"
import { SelecaoChips } from "@/components/demandas/SelecaoChips"
import { QuickWhatsapp } from "@/components/ui/QuickWhatsapp"
import { fetcher } from "@/lib/fetcher"
import { rotaDeModuloDesligado } from "@/lib/modulos"
import { extrairCopy } from "@/lib/copy-criativo"
import { formatarData, hojeEmSaoPaulo, prazoVencido } from "@/lib/datas"
import { ehImagem, extensaoDe, nomeParaMostrar } from "@/lib/nome-arquivo"
import { focoDe, rotuloInstitucional } from "@/lib/foco-demanda"
import { useMarcas } from "./SecaoFoco"


const STATUS_LABELS: Record<string, string> = {
  pedido_criado: "Pedido Criado",
  aguardando_triagem: "Aguardando Triagem",
  aguardando_aprovacao_interna: "Aguardando Aprovação",
  planejamento: "Em Planejamento",
  videomaker_notificado: "Videomaker Notificado",
  videomaker_aceitou: "Videomaker Aceitou",
  videomaker_recusou: "Videomaker Recusou",
  captacao_agendada: "Captação Agendada",
  // Não é status: é o marcador de início real da captação, gravado no mesmo
  // histórico (EVENTO_CAPTACAO_INICIADA em lib/status.ts). Entra aqui só para
  // esta timeline não exibir o slug cru quando um Job de cobertura for aberto
  // por esta tela.
  captacao_iniciada: "Captação Iniciada",
  captacao_realizada: "Captação Realizada",
  brutos_enviados: "Brutos Enviados",
  editor_atribuido: "Editor Atribuído",
  fila_edicao: "Fila de Edição",
  editando: "Em Edição",
  edicao_finalizada: "Edição Finalizada",
  revisao_pendente: "Aguardando Revisão",
  revisao_reprovada: "Revisão Reprovada",
  ajuste_solicitado: "Ajuste Solicitado",
  aguardando_aprovacao_cliente: "Aguardando Cliente",
  aprovado_cliente: "Aprovado pelo Cliente",
  reprovado_cliente: "Reprovado pelo Cliente",
  aprovado: "Aprovado",
  postagem_pendente: "Para Postar",
  postado: "Postado",
  entregue_cliente: "Entregue ao Cliente",
  urgencia_pendente_aprovacao: "Urgência Pendente",
  urgencia_aprovada: "Urgência Aprovada",
  impedimento: "Com Impedimento",
  encerrado: "Encerrado",
  expirado: "Expirado",
}

const GROWTH_STATUS_LABELS: Record<string, string> = {
  videomaker_notificado: "Responsável Notificado",
  videomaker_aceitou: "Responsável Aceitou",
  videomaker_recusou: "Responsável Recusou",
  captacao_agendada: "Briefing Agendado",
  captacao_realizada: "Briefing Concluído",
  brutos_enviados: "Materiais Enviados",
  editor_atribuido: "Responsável Atribuído",
  fila_edicao: "Fila de Criação",
  editando: "Em Criação",
  edicao_finalizada: "Criativo Finalizado",
  revisao_pendente: "Revisão Pendente",
  aguardando_aprovacao_cliente: "Aguardando Aprovação",
  aprovado_cliente: "Aprovado pelo Cliente",
  reprovado_cliente: "Ajuste Solicitado",
  postagem_pendente: "Programado",
  postado: "Publicado",
  entregue_cliente: "Finalizado",
}

// A área diz QUEM PRODUZ; o departamento diz QUEM PEDIU. São eixos diferentes, e
// misturá-los quebrava 104 demandas: um vídeo institucional solicitado pelo
// departamento de Growth é produção audiovisual, mas caía na interface de Growth
// — aparecia "Equipe Growth" e o visualizador de artes onde deveria haver
// videomaker, editor e player. Só a área decide a interface.
function isGrowthDemand(d?: { area?: string | null }) {
  return String(d?.area ?? "").toLowerCase() === "design"
}

function statusLabel(status: string, growth: boolean) {
  return (growth ? GROWTH_STATUS_LABELS[status] : undefined) ?? STATUS_LABELS[status] ?? status
}

function isImageUrl(url: string) {
  return /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url)
}

function formatDetailLabel(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase())
}

function formatDetailValue(value: unknown) {
  if (typeof value === "boolean") return value ? "Sim" : "Não"
  if (Array.isArray(value)) return value.filter(Boolean).join(", ")
  if (value === null || value === undefined || value === "") return "Não informado"
  return String(value)
}

function getDemandCopy(growth: boolean) {
  if (growth) {
    return {
      teamTitle: "Equipe Growth",
      responsibleLabel: "Responsável",
      productionTitle: "Materiais",
      rawLabel: "Materiais e referências",
      addRaw: "Adicionar link de materiais",
      rawSaved: "Link de materiais salvo!",
      rawRemoveConfirm: "link de materiais",
      rawUploaded: "Materiais enviados.",
      finalLabel: "Arquivos Finais",
      finalSingleLabel: "Arquivo Final",
      finalEditLabel: "Arquivo final (arte ou criativo)",
      finalRemoveConfirm: "este arquivo final",
      finalRemoved: "Arquivo removido!",
      finalRemoveError: "Erro ao remover arquivo",
      addFinalButton: "Enviar outro arquivo",
      sendApprovalButton: "Enviar arte para aprovação",
      finalCountLabel: "arquivo(s)",
      progressHint: "Upload → aprovação → download na Biblioteca",
      uploadModalTitle: "Enviar arte para aprovação",
      rawUploadModalTitle: "Enviar materiais",
      uploadModalDescription: "Envie o arquivo final e gere o link de aprovação para o cliente.",
      rawUploadModalDescription: "Faça upload dos materiais/referências ou informe o link.",
      fileAccept: "image/*,.pdf,.zip,.psd,.ai,.fig,.svg,.webp,.png,.jpg,.jpeg,.mp4,.mov",
      uploadFormat: "imagens, pdf, zip, psd, ai, fig, svg ou vídeo curto",
      contentTypeFallback: "application/octet-stream",
      approvalTitle: "Aprovação do Criativo",
      dateCaptureLabel: "Entrega",
      noInline: "Não é possível visualizar inline.",
      viewAction: "Visualizar",
    }
  }

  return {
    teamTitle: "Equipe da Demanda",
    responsibleLabel: "Responsável",
    productionTitle: "Material da produção",
    rawLabel: "Brutos",
    addRaw: "Adicionar link de brutos",
    rawSaved: "Link de brutos salvo!",
    rawRemoveConfirm: "link de brutos",
    rawUploaded: "Brutos enviados.",
    finalLabel: "Vídeos Finais",
    finalSingleLabel: "Vídeo Final",
    finalEditLabel: "Vídeo final (editado)",
    finalRemoveConfirm: "este vídeo final",
    finalRemoved: "Vídeo removido!",
    finalRemoveError: "Erro ao remover vídeo",
    addFinalButton: "Enviar mais um vídeo",
    sendApprovalButton: "Enviar para aprovação",
    finalCountLabel: "vídeo(s)",
    progressHint: "Upload → aprovação → download na galeria",
    uploadModalTitle: "Enviar para aprovação",
    rawUploadModalTitle: "Enviar brutos",
    uploadModalDescription: "Envie o vídeo final e gere o link de aprovação para o cliente.",
    rawUploadModalDescription: "Faça upload do material bruto filmado ou informe o link.",
    fileAccept: "video/*,.zip",
    uploadFormat: "mp4, mov, avi, webm",
    contentTypeFallback: "video/mp4",
    approvalTitle: "Aprovação de Vídeo",
    dateCaptureLabel: "Captação",
    noInline: "Não é possível reproduzir inline.",
    viewAction: "Ver vídeo",
  }
}

interface EquipeOpcao { value: string; label: string; subtitle: string; tipoContrato: string; origem: "vm" | "ed" | "user"; score?: Score; scoreTexto?: string }
interface ArquivoVideo { id: string; tipoArquivo: string; url: string; originalUrl?: string | null; nomeArquivo: string; sequencia: number | null; createdAt: string; thumbnailUrl?: string | null }

/**
 * Avisa que o link de aprovação morreu — e oferece a renovação num clique.
 *
 * A tela mostrava o link em verde com check mesmo depois de vencido. Quem
 * acompanhava a demanda achava que o cliente tinha o vídeo em mãos; o cliente
 * abria e via "Link inválido", sem nenhuma saída na página. Em 17/08/2026 isso
 * valia para 44 das 49 aprovações pendentes.
 *
 * A rota de renovar já existia (PATCH, +30 dias) e nenhuma tela a chamava.
 */
function AvisoLinkExpirado({ linkCliente, expiresAt, onRenovado }: {
  linkCliente?: string | null
  expiresAt?: string | null
  onRenovado: () => void
}) {
  const [renovando, setRenovando] = useState(false)
  if (!linkCliente || !expiresAt) return null
  const venceu = new Date(expiresAt) < new Date()
  if (!venceu) return null

  const token = linkCliente.split("/aprovar/")[1]?.split(/[?#]/)[0]
  const quando = new Date(expiresAt).toLocaleDateString("pt-BR")

  async function renovar() {
    if (!token) return
    setRenovando(true)
    try {
      const r = await fetch(`/api/aprovacao-video/${token}`, { method: "PATCH" })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Erro ao renovar")
      toast.success("Link renovado por mais 30 dias. Pode reenviar ao cliente.")
      onRenovado()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui renovar o link")
    } finally { setRenovando(false) }
  }

  return (
    <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 space-y-2">
      <p className="text-xs text-red-300">
        <b>Este link expirou em {quando}.</b> Quem abrir vê “Link inválido” — o vídeo não chega ao cliente.
      </p>
      <button
        onClick={renovar}
        disabled={renovando || !token}
        className="w-full flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-semibold py-2 rounded-lg transition-colors"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${renovando ? "animate-spin" : ""}`} />
        {renovando ? "Renovando..." : "Renovar por mais 30 dias"}
      </button>
    </div>
  )
}

export function DemandaDetalhe({ demandaId, mode = "page", onClose }: { demandaId: string; mode?: "page" | "modal"; onClose?: () => void }) {
  const { presentation, setPresentation } = useDetailPresentation()
  // Aba do detalhe, guardada junto da demanda a que pertence. A primeira vem da
  // etapa quando a demanda carrega (abaInicial); depois só a pessoa troca —
  // mudar o status enquanto ela trabalha não a arrasta para outra aba.
  const [abaAtual, setAbaAtual] = useState<{ demandaId: string; aba: AbaDoDetalhe } | null>(null)
  const id = demandaId
  const router = useRouter()
  const searchParams = useSearchParams()

  // ── Estado geral ──────────────────────────────────────────────────────────
  const [editMode, setEditMode] = useState(false)

  const [saving, setSaving] = useState(false)
  const [salvandoResponsaveis, setSalvandoResponsaveis] = useState(false)
  const [salvandoProdutos, setSalvandoProdutos] = useState(false)
  const [comentario, setComentario] = useState("")
  const [sendingComment, setSendingComment] = useState(false)
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [linkGerado, setLinkGerado] = useState("")
  const [urlVideoInput, setUrlVideoInput] = useState("")
  const [gerandoLink, setGerandoLink] = useState(false)
  const [linkModalTab, setLinkModalTab] = useState<"upload" | "url">("upload")
  const [linkModalFile, setLinkModalFile] = useState<File | null>(null)
  const [linkModalTipo, setLinkModalTipo] = useState<"final" | "brutos">("final")
  const fileRefLinkModal = useRef<HTMLInputElement>(null)
  const [playerUrl, setPlayerUrl] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [compartilhando, setCompartilhando] = useState(false)
  // null = ainda não mexemos nesta sessão; a origem da verdade é a demanda.
  const [linkPublicoLocal, setLinkPublicoLocal] = useState<string | null | undefined>(undefined)
  // ── Campos editáveis ──────────────────────────────────────────────────────
  const [titulo, setTitulo] = useState("")
  const [descricao, setDescricao] = useState("")
  const [cidade, setCidade] = useState("")
  const [dataLimite, setDataLimite] = useState("")
  const [dataCaptacao, setDataCaptacao] = useState("")
  const [videomakerId, setVideomakerId] = useState("")
  const [editorId, setEditorId] = useState("")
  const [linkBrutos, setLinkBrutos] = useState("")
  const [linkFinal, setLinkFinal] = useState("")
  const [localGravacao, setLocalGravacao] = useState("")
  const [classificacao, setClassificacao] = useState("")
  const [produtoId, setProdutoId] = useState("")
  // ── Documentos anexados ───────────────────────────────────────────────────
  // O player da aprovação embutida: o "[1:07]" do aviso de ajuste no topo leva até ele.
  const videoAprovacaoRef = useRef<HTMLVideoElement | null>(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [docUploadProgress, setDocUploadProgress] = useState(0)
  const fileRefDoc = useRef<HTMLInputElement>(null)

  // ── SWR ───────────────────────────────────────────────────────────────────
  const { data, mutate, error: erroAoAbrir } = useSWR(`/api/demandas/${id}`, fetcher)
  const demanda = data?.demanda
  const isGrowth = isGrowthDemand(demanda)
  const copy = getDemandCopy(isGrowth)
  // "É Job" pela mesma regra dos quadros (lib/quadro-do-card.ts), que o servidor
  // já devolve resolvida: videomaker externo escalado, ou cobertura ainda sem
  // videomaker. A marca de cobertura é a reserva enquanto a resposta não chega.
  const ehCobertura = !isGrowth && (data?.quadro
    ? data.quadro === "jobs"
    : ehSolicitacaoDeCobertura({ tipoVideo: demanda?.tipoVideo, departamento: demanda?.departamento }))
  // As abas mudam com a etapa (lib/job-fase.ts): Aprovação só aparece da
  // aprovação em diante ou depois do primeiro envio, e é onde o detalhe abre
  // em Aprovação, Para postar e Concluído. No resto abre no Pedido.
  // Na gravação externa a ação mora no próximo passo da ficha, no Pedido: o
  // "Ir para…" do topo levaria à aba Aprovação, que é da publicação.
  const lugarDaAcao: LugarDaAcao | null = demanda && !ehCobertura ? ABA_DA_ACAO[demanda.statusInterno as keyof typeof ABA_DA_ACAO] ?? null : null
  const dadosDasAbas = demanda ? {
    statusInterno: demanda.statusInterno as string,
    statusVisivel: demanda.statusVisivel as string,
    linkCliente: demanda.linkCliente as string | null,
    finaisEnviados: ((demanda.arquivos ?? []) as { tipoArquivo: string }[]).filter((a) => a.tipoArquivo === "final").length,
  } : null
  // Gravação externa não tem a aba Aprovação: ela é da publicação, e aqui o
  // fim é o envio ao cliente, que está no próximo passo da ficha.
  const abas: AbaDoDetalhe[] = (dadosDasAbas ? abasDoDetalhe(dadosDasAbas) : ["pedido", "arquivos", "conversa"] as AbaDoDetalhe[])
    .filter((a) => !ehCobertura || a !== "aprovacao")
  // Aprovado (Para postar ou Concluído): não se manda mais versão para o cliente.
  const aprovacaoConcluida = !!demanda && ["para_postar", "finalizado"].includes(demanda.statusVisivel)
  // A gravação externa abre sempre no Pedido: é lá que está o próximo passo
  // (PassoDaGravacao). A aba Aprovação continua um clique ao lado.
  if (dadosDasAbas && demanda?.id === id && abaAtual?.demandaId !== id) setAbaAtual({ demandaId: id, aba: ehCobertura ? "pedido" : abaInicial(dadosDasAbas) })
  const abaEscolhida: AbaDoDetalhe = abaAtual?.demandaId === id ? abaAtual.aba : "pedido"
  // Escolheu Aprovação e a demanda voltou para antes dela: cai no Pedido.
  const detailTab: AbaDoDetalhe = abas.includes(abaEscolhida) ? abaEscolhida : "pedido"
  const setDetailTab = (aba: AbaDoDetalhe) => setAbaAtual({ demandaId: id, aba })
  // "Equipe" mora embaixo do Pedido: abre o Pedido e rola até o bloco.
  function irParaAcao(lugar: LugarDaAcao) {
    if (lugar !== "equipe") return setDetailTab(lugar)
    setDetailTab("pedido")
    requestAnimationFrame(() => document.getElementById(`equipe-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  // "Escalar videomaker" no "Agora" da gravação: leva à equipe e já abre a
  // lista de videomakers com a busca (EscolhaComBusca).
  const [abrirListaVm, setAbrirListaVm] = useState(0)
  // "Enviar para um WhatsApp" (11/11/2026): o link de entrega ou o de aprovação
  // para um número digitado. Guarda qual dos dois está aberto.
  const [envioWhatsapp, setEnvioWhatsapp] = useState<"entrega" | "aprovacao" | null>(null)
  function escalarVideomaker() {
    irParaAcao("equipe")
    setAbrirListaVm((n) => n + 1)
  }

  // Listas atuais para os campos de múltipla escolha. A M2M já vinha no GET —
  // só nunca era renderizada, então a tela mostrava um valor onde havia vários.
  const responsaveisAtuais: string[] = (
    (demanda?.responsaveis as { usuario?: { id?: string } }[] | undefined) ?? []
  )
    .map((r) => r.usuario?.id)
    .filter((v): v is string => !!v)
  const produtosAtuais: string[] = (
    (demanda?.produtos as { produtoId?: string }[] | undefined) ?? []
  )
    .map((p) => p.produtoId)
    .filter((v): v is string => !!v)

  const { data: dataMe } = useSWR("/api/me", fetcher)
  // O evento de cobertura mora em /coberturas, do módulo eventos. Sem o módulo
  // a rota devolve ao Dashboard: nem converter nem abrir. Espera o perfil para
  // não mostrar o botão e tirá-lo em seguida.
  const temEventos = !!dataMe?.modulos && !rotaDeModuloDesligado("/coberturas", dataMe.modulos)
  const { data: dataOpcoesCaptacao } = useSWR<{ opcoes: EquipeOpcao[] }>("/api/equipe-disponivel?papel=captacao", fetcher)
  const { data: dataOpcoesEdicao } = useSWR<{ opcoes: EquipeOpcao[] }>("/api/equipe-disponivel?papel=edicao", fetcher)
  const { data: dataProdutos } = useSWR<{ produtos: { id: string; nome: string }[] }>("/api/produtos", fetcher)
  const marcas = useMarcas(true)
  const { data: dataGrowthResponsaveis } = useSWR<{
    responsaveis: { id: string; nome: string; email?: string | null; tipo?: string | null; label: string }[]
  }>(isGrowth ? "/api/growth/responsaveis" : null, fetcher)
  const { data: dataLinhasProjetos } = useSWR<{
    linhas: { id: string; nome: string; descricao?: string | null; ativo: boolean }[]
  }>(isGrowth ? "/api/growth/linhas-projetos?incluirInativas=1" : null, fetcher)
  const opcoesCaptacao = dataOpcoesCaptacao?.opcoes ?? []
  const opcoesEdicao = dataOpcoesEdicao?.opcoes ?? []
  // As listas com busca de videomaker e editor (EscolhaComBusca): os mesmos
  // grupos e o mesmo "Nome · Cidade" do <select> que elas substituem.
  // O score da rede (Onda 2B) vai como marca, fora da busca: "★ 4,6 · 12 avaliações".
  const paraOpcao = (o: EquipeOpcao, extra?: string | null) => ({
    value: o.value, label: o.label, detalhe: o.subtitle || null,
    extra: [extra, o.scoreTexto ? ` · ${o.scoreTexto}` : null].filter(Boolean).join("") || null,
  })
  const gruposCaptacao: GrupoDaLista[] = [
    { rotulo: "Externos (freelance)", opcoes: opcoesCaptacao.filter((o) => o.tipoContrato === "externo").map((o) => paraOpcao(o)) },
    { rotulo: "Internos / Social", opcoes: opcoesCaptacao.filter((o) => o.tipoContrato !== "externo")
      .map((o) => paraOpcao(o, o.origem === "user" ? " (usuário)" : o.origem === "ed" ? " (editor)" : null)) },
  ].filter((g) => g.opcoes.length > 0)
  const gruposEdicao: GrupoDaLista[] = [
    { rotulo: "Internos (equipe)", opcoes: opcoesEdicao.filter((o) => o.tipoContrato === "interno").map((o) => paraOpcao(o, o.origem === "user" ? " (usuário)" : null)) },
    { rotulo: "Externos (freelance)", opcoes: opcoesEdicao.filter((o) => o.tipoContrato !== "interno").map((o) => paraOpcao(o, o.origem === "vm" ? " (videomaker)" : null)) },
  ].filter((g) => g.opcoes.length > 0)
  const produtos = dataProdutos?.produtos ?? []
  const papelAtual = String(dataMe?.membership?.papel ?? dataMe?.tipo ?? "").toLowerCase()
  // Espelhamento cross-tenant: de que lado da mesa esta empresa está neste card.
  // Vem resolvido do servidor — a tela não sabe o que é uma aresta.
  const espelho = data?.espelho as EspelhoDoCard | null | undefined
  // Quem EXECUTA o card de outra empresa não o gerencia: editar briefing,
  // excluir e gerar link público de acompanhamento são da dona. O servidor já
  // recusa com 404/403; isto evita oferecer o botão que vai falhar, que é a pior
  // forma de alguém descobrir uma fronteira.
  const souExecutorExterno = espelho?.papel === "destino"
  const podeGerenciar = !souExecutorExterno && (papelAtual === "admin" || papelAtual === "gestor")
  const podeEditar = !souExecutorExterno && (podeGerenciar || Boolean(dataMe?.permissoes?.editarDemanda))
  const podeExcluir = !souExecutorExterno && (podeGerenciar || Boolean(dataMe?.permissoes?.excluirDemanda))
  // Quem faz a peça: responsável, editor ou designer deste card.
  const souResponsavel = !!dataMe?.id && [
    ...((demanda?.responsaveis as { usuario?: { id?: string } }[] | undefined) ?? []).map((r) => r.usuario?.id),
    demanda?.responsavel?.id, demanda?.editor?.usuarioId, demanda?.designer?.usuarioId,
  ].includes(dataMe.id)
  // "Enviar para aprovação" saiu da aba Entrega para a faixa do topo: em
  // Edição/Fazendo (ou depois de um ajuste pedido), para quem faz a peça ou gerencia.
  const podeEnviarAgora = !!demanda && PODE_ENVIAR_PARA_APROVACAO.includes(demanda.statusInterno) && (souResponsavel || podeEditar)

  // ── Converter em Job (cobertura) ────────────────────────────────────────────
  // Não duplica registro: a rota faz UPDATE da classificação nesta mesma
  // demanda. Id, solicitante, briefing, arquivos, comentários, histórico, datas
  // e responsáveis continuam onde estão — o que muda é de qual quadro ela é.
  const [convertendo, setConvertendo] = useState(false)

  // A barra de ações é do videomaker DO job. A autorização de verdade está na
  // guarda do servidor; aqui é só para não mostrar botão que não é dele.
  const { data: meVM } = useSWR<{ videomaker: { id: string } | null }>(
    ehCobertura ? "/api/me/videomaker" : null,
    fetcher
  )
  const souOVideomakerDoJob =
    !!meVM?.videomaker && !!demanda?.videomaker && meVM.videomaker.id === demanda.videomaker.id

  // "Mover para Demandas": o caminho de volta, aberto pelo botão do topo.
  const [moverAberto, setMoverAberto] = useState(false)
  function abrirMoverParaDemandas() {
    setDetailTab("pedido")
    setMoverAberto(true)
  }

  async function converterEmJob() {
    if (!demanda) return
    setConvertendo(true)
    try {
      const res = await fetch(`/api/jobs/${demanda.id}/converter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ para: "job" }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? "Não foi possível converter")
      toast.success("Convertida em gravação externa — agora aparece em Gravações Externas")
      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao converter")
    } finally {
      setConvertendo(false)
    }
  }

  // O atalho ?edit=true só abre o formulário completo para quem realmente pode editar.
  useEffect(() => {
    if (dataMe && searchParams.get("edit") === "true" && podeEditar) setEditMode(true)
  }, [dataMe, searchParams, podeEditar])

  // ── Sincroniza campos ao carregar demanda ─────────────────────────────────
  //
  // O gate era só `!editMode`, e isso quebrava o atalho `?edit=true` do kanban:
  // `/api/me` responde antes de `/api/demandas/[id]` (vem do cache do SWR), o
  // editMode ligava com a demanda ainda vazia, e a sincronização nunca rodava.
  // O formulário abria em branco e o Salvar mandava tudo vazio — a API barrava
  // no título ("deve ter pelo menos 3 caracteres") e, se não barrasse, teria
  // apagado cidade, links e local de gravação. Agora a demanda é sincronizada
  // pelo menos uma vez, mesmo se o editMode chegar primeiro; depois disso o
  // editMode segura a revalidação para não atropelar o que a pessoa digitou.
  const idSincronizado = useRef<string | null>(null)
  useEffect(() => {
    if (!demanda) return
    if (editMode && idSincronizado.current === demanda.id) return
    idSincronizado.current = demanda.id
    setTitulo(demanda.titulo ?? "")
    setDescricao(demanda.descricao ?? "")
    setCidade(demanda.cidade ?? "")
    setDataLimite(demanda.dataLimite ? demanda.dataLimite.split("T")[0] : "")
    setDataCaptacao(diaDoCampo(demanda.dataCaptacao))
    setVideomakerId(demanda.videomaker ? `vm:${demanda.videomaker.id}` : "")
    setEditorId(demanda.editor ? `ed:${demanda.editor.id}` : "")
    setLinkBrutos(demanda.linkBrutos ?? "")
    setLinkFinal(demanda.linkFinal ?? "")
    setLocalGravacao(demanda.localGravacao ?? "")
    setClassificacao(demanda.classificacao ?? "")
    setProdutoId(demanda.produtos?.[0]?.produtoId ?? "")
  }, [demanda, editMode])

  // ── Salvar edição ─────────────────────────────────────────────────────────
  async function salvar() {
    setSaving(true)
    try {
      const res = await fetch(`/api/demandas/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Título e descrição NÃO entram: este formulário não tem campo para
          // eles (o título tem InlineEdit e o briefing, o Editar dele). Mandá-los daqui
          // só criava a chance de reenviar um valor velho — ou vazio.
          cidade,
          dataLimite: dataLimite || null,
          // Só o dia, e só se mudou: a captação pode ter horário (ficha da
          // gravação), e reenviar o dia apagava a hora (lib/ficha-do-job.ts).
          dataCaptacao: diaComHorarioMantido(demanda?.dataCaptacao, dataCaptacao),
          videomakerId: videomakerId || null,
          editorId: editorId || null,
          // Na gravação externa os links não têm campo neste formulário: entram
          // e trocam pelo "Agora". Reenviá-los daqui gravaria um valor velho.
          ...(ehCobertura ? {} : { linkBrutos: linkBrutos || null, linkFinal: linkFinal || null }),
          localGravacao: localGravacao || null,
          classificacao: classificacao || null,
          produtoId: produtoId || null,
        }),
      })
      if (!res.ok) throw await erroDaResposta(res, "Não foi possível salvar a demanda.")
      toast.success("Demanda atualizada!")
      setEditMode(false)
      mutate()
    } catch (e) {
      // Título e prazo (InlineEdit) e briefing (Briefing) mostram o erro no
      // próprio campo. Aqui o toast já carrega a mensagem específica da
      // API, não um "erro ao salvar" genérico.
      toast.error(mensagemDeErro(e, "Não foi possível salvar a demanda."))
    } finally {
      setSaving(false)
    }
  }

  // Salva um único campo (edição inline). Lança ErroApi com a mensagem da API —
  // o InlineEdit mostra esse texto embaixo do próprio campo.
  async function salvarCampo(patch: Record<string, unknown>) {
    const res = await fetch(`/api/demandas/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
    if (!res.ok) throw await erroDaResposta(res, "Não foi possível salvar este campo.")
    await mutate()
  }

  // O próximo passo da gravação externa (PassoDaGravacao): grava o link do
  // passo, se houver, e anda o status pela mesma rota do quadro.
  // `finalDireto`: o vídeo final sem os brutos (10/12/2026), que a guarda confere.
  async function avancarGravacao(statusInterno: string, patch?: Record<string, unknown>, extra?: { finalDireto?: boolean }) {
    if (patch) await salvarCampo(patch)
    const res = await fetch(`/api/demandas/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statusInterno, origem: "manual", ...(extra?.finalDireto ? { finalDireto: true } : {}) }),
    })
    if (!res.ok) throw await erroDaResposta(res, "Não foi possível avançar a gravação.")
    toast.success(`Gravação em ${ROTULO_DA_ETAPA[etapaDaGravacao({ statusInterno })]}`)
    await mutate()
  }

  // Os brutos ou o vídeo final da gravação, subidos no bloco "Arquivos"
  // (Giovani, 04 e 05/11/2026): o mesmo envio de Demandas, com o nome do
  // arquivo para quem baixa. Grava o link e o Arquivo; o passo anda depois, no
  // "Agora" (ou já, se o arquivo completou o material). Devolve o endereço.
  async function enviarArquivoDaGravacao(tipo: "brutos" | "final", file: File, onProgress: (pct: number) => void) {
    const url = await enviarVideo(id, file, tipo, { contentTypeFallback: "video/mp4", comThumbnail: tipo === "final", nomeArquivo: file.name, onProgress })
    await mutate()
    return url
  }

  // Um link colado como vídeo da gravação vira Arquivo "final", como o subido:
  // dá para ter mais de um, cada um com miniatura (Giovani, 05/11/2026). O
  // nome é o do provedor ("Vídeo no Drive"), não o fim da URL ("view").
  // Os links dos brutos também (10/12/2026): vários, cada um um registro.
  async function registrarVideoDaGravacao(url: string, tipo: "final" | "brutos" = "final") {
    const res = await fetch(`/api/demandas/${id}/upload-video`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      // O bruto colado costuma ser pasta: "Link dos brutos", e a linha mostra o endereço.
      body: JSON.stringify({ url, tipo, nomeArquivo: tipo === "brutos" ? "Link dos brutos" : nomeDoVideo({ url }) }),
    })
    if (!res.ok) throw await erroDaResposta(res, tipo === "brutos" ? "Não foi possível registrar o link dos brutos." : "Não foi possível registrar o link do vídeo.")
    await mutate()
  }

  // Tira um vídeo da gravação: o registro (o arquivo continua guardado; o
  // linkFinal passa ao último que ficou) ou, no link antigo sem registro, o linkFinal.
  async function removerVideoDaGravacao(arquivoId: string | null, tipo: "final" | "brutos" = "final") {
    if (arquivoId) {
      const res = await fetch(`/api/demandas/${id}/upload-video`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: null, tipo, arquivoId }),
      })
      if (!res.ok) throw await erroDaResposta(res, "Não foi possível tirar o arquivo.")
      await mutate()
    } else {
      await salvarCampo(tipo === "brutos" ? { linkBrutos: null } : { linkFinal: null })
    }
  }

  // O link público da gravação (o do Compartilhar): o vídeo subido abre para o
  // cliente com o token dele. Já ativo, só devolve; senão gera, como o botão.
  async function garantirLinkPublico(): Promise<string | null> {
    if (demanda?.publicTokenAtivo && demanda.publicToken) return demanda.publicToken
    const res = await fetch(`/api/demandas/${id}/compartilhar`, { method: "POST" })
    const j = await res.json().catch(() => ({})) as { link?: string; error?: string }
    if (!res.ok || !j.link) throw new Error(j.error ?? "Não foi possível gerar o link público.")
    setLinkPublicoLocal(j.link)
    await mutate()
    return new URL(j.link).pathname.split("/d/")[1] ?? null
  }

  async function excluirDemanda() {
    if (!confirm(`Tem certeza que deseja excluir a demanda ${demanda.codigo}? Esta ação não pode ser desfeita.`)) return
    try {
      const res = await fetch(`/api/demandas/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const err = await res.json().catch(() => ({} as { error?: string }))
        throw new Error(err.error ?? "Erro ao excluir")
      }
      toast.success("Demanda excluída!")
      if (mode === "modal") onClose?.()
      else router.push("/demandas")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao excluir")
    }
  }

  function cancelarEdicao() {
    setEditMode(false)
    if (demanda) {
      setTitulo(demanda.titulo ?? "")
      setDescricao(demanda.descricao ?? "")
      setCidade(demanda.cidade ?? "")
      setDataLimite(demanda.dataLimite ? demanda.dataLimite.split("T")[0] : "")
      setDataCaptacao(diaDoCampo(demanda.dataCaptacao))
      setVideomakerId(demanda.videomaker ? `vm:${demanda.videomaker.id}` : "")
      setEditorId(demanda.editor ? `ed:${demanda.editor.id}` : "")
      setLinkBrutos(demanda.linkBrutos ?? "")
      setLinkFinal(demanda.linkFinal ?? "")
      setLocalGravacao(demanda.localGravacao ?? "")
      setClassificacao(demanda.classificacao ?? "")
      setProdutoId(demanda.produtos?.[0]?.produtoId ?? "")
    }
  }

  // ── Upload via URL presigned (bypass limite 4.5MB do Vercel) ────────────
  // O envio é o de lib/upload-video, o mesmo que o card da gravação externa usa.
  // A capa sai do vídeo final, menos no Growth (arte não tem quadro).
  function uploadPresigned(file: File, tipo: "brutos" | "final"): Promise<string> {
    return enviarVideo(id, file, tipo, { contentTypeFallback: copy.contentTypeFallback, comThumbnail: !isGrowth })
  }

  // ── Upload de documentos (PDF, Word, Excel…) via Supabase presigned URL ───
  async function uploadDocumento(file: File) {
    if (documentoMuitoGrande(file)) {
      toast.error("Arquivo acima de 25 MB — anexe um link ou reduza o arquivo.")
      return
    }
    setUploadingDoc(true)
    setDocUploadProgress(0)
    try {
      await enviarDocumento(id, file, setDocUploadProgress)
      toast.success("Documento anexado.")
      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao anexar documento")
    } finally {
      setUploadingDoc(false)
      setDocUploadProgress(0)
    }
  }

  async function deletarDocumento(arquivoId: string) {
    if (!confirm("Remover este documento?")) return
    const res = await fetch(`/api/demandas/${id}/upload-video`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: null, tipo: "documento", arquivoId }),
    })
    if (res.ok) { toast.success("Documento removido"); mutate() }
    else toast.error("Erro ao remover")
  }

  // Os documentos do card (PDF, Word, planilha, imagem), com o "Anexar". Na
  // gravação externa vão para o fim do bloco "Arquivos" da ficha (compacto);
  // em Demandas, ficam na aba de arquivos, como sempre.
  function documentosDoCard(compacto = false) {
    const docs: ArquivoVideo[] = (demanda.arquivos ?? []).filter((a: ArquivoVideo) => a.tipoArquivo === "documento")
    return (
      <>
        <div className={compacto ? "mb-2 flex items-center justify-between gap-2" : surface.sectionHead}>
          {compacto ? (
            <p className={cn(surface.subTitle, "mb-0")}>
              Documentos{docs.length > 0 && <span className={surface.count}>{docs.length}</span>}
            </p>
          ) : (
            <h2 className={surface.sectionTitle}>
              <FileText aria-hidden /> Documentos
              {docs.length > 0 && <span className={surface.count}>{docs.length}</span>}
            </h2>
          )}
          <button type="button" onClick={() => fileRefDoc.current?.click()} disabled={uploadingDoc} className={surface.btn}>
            {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
            {uploadingDoc ? `${docUploadProgress}%` : "Anexar"}
          </button>
          <input
            ref={fileRefDoc}
            type="file"
            className="hidden"
            accept={ACCEPT_DOCUMENTOS}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) { uploadDocumento(f); e.target.value = "" } }}
          />
        </div>
        {docs.length === 0 ? (
          <p className={surface.empty}>
            Nenhum anexo. Use &quot;Anexar&quot; para PDF, Word, Excel ou imagem (PNG, JPEG), até 25 MB cada.
          </p>
        ) : (
          <div className={surface.fileList}>
            {docs.map((arq: ArquivoVideo, i: number) => {
              const ext = extensaoDe(arq.nomeArquivo || arq.url.split("?")[0]).toUpperCase() || "?"
              const nome = nomeParaMostrar(arq.nomeArquivo, i + 1)
              const imagem = extensaoDe(arq.nomeArquivo) ? ehImagem(arq.nomeArquivo) : isImageUrl(arq.url)
              return (
                <div key={arq.id} className={surface.fileRow}>
                  {imagem
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={arq.url} alt="" className={surface.fileThumb} loading="lazy" />
                    : <span className={surface.fileBadge}>{ext}</span>}
                  <span className={surface.fileName}>
                    <a href={arq.url} target="_blank" rel="noopener noreferrer" title={arq.nomeArquivo}>{nome}</a>
                    <span>{ext}{arq.createdAt ? ` · ${formatarData(arq.createdAt)}` : ""}</span>
                  </span>
                  <span className={surface.fileActions}>
                    <a href={arq.url} target="_blank" rel="noopener noreferrer" title="Baixar" aria-label={`Baixar ${nome}`} className={surface.iconBtn}>
                      <Download aria-hidden />
                    </a>
                    <button type="button" onClick={() => deletarDocumento(arq.id)} title="Remover" aria-label={`Remover ${nome}`} className={surface.iconBtn} data-perigo>
                      <Trash2 aria-hidden />
                    </button>
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </>
    )
  
  }

  // ── Atribuição rápida (sem entrar em edit mode) ───────────────────────────
  async function atribuirRapido(campo: "videomakerId" | "editorId", valor: string) {
    try {
      const res = await fetch(`/api/demandas/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [campo]: valor || null }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({} as { error?: string }))
        throw new Error(err.error ?? "Erro ao atribuir")
      }
      const label = campo === "videomakerId" ? "Videomaker atribuído!" : "Editor atribuído!"
      toast.success(label)
      await mutate()
    } catch (e) {
      toast.error(mensagemDeErro(e))
    }
  }

  // ── Comentário ────────────────────────────────────────────────────────────
  async function enviarComentario() {
    if (!comentario.trim()) return
    setSendingComment(true)
    try {
      await fetch(`/api/demandas/${id}/comentarios`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: comentario }),
      })
      setComentario("")
      mutate()
    } finally {
      setSendingComment(false)
    }
  }

  // ── Enviar vídeo (upload + aprovação para final | apenas upload para brutos) ─
  function abrirModalUpload(tipo: "final" | "brutos") {
    setLinkModalTipo(tipo)
    setLinkModalTab("upload")
    setLinkModalFile(null)
    setLinkGerado("")
    setUrlVideoInput("")
    setShowLinkModal(true)
  }

  async function gerarLinkAprovacao() {
    if (linkModalTab === "upload" && !linkModalFile) return
    if (linkModalTab === "url" && !urlVideoInput.trim()) return
    setGerandoLink(true)
    try {
      let videoUrl = urlVideoInput.trim()

      if (linkModalTab === "upload" && linkModalFile) {
        // Final e brutos vão para o armazenamento do NuFlow por URL assinada.
        if (linkModalTipo === "final") {
          videoUrl = await uploadPresigned(linkModalFile, "final")
          setLinkFinal(videoUrl)
        } else {
          videoUrl = await uploadPresigned(linkModalFile, "brutos")
          setLinkBrutos(videoUrl)
        }
      } else {
        // URL externa: salva diretamente no DB
        const salvo = await fetch(`/api/demandas/${id}/upload-video`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: videoUrl, tipo: linkModalTipo }),
        })
        if (!salvo.ok) throw new Error("Não foi possível registrar o arquivo. Tente novamente.")
        if (linkModalTipo === "final") setLinkFinal(videoUrl)
        else setLinkBrutos(videoUrl)
      }

      // Brutos: apenas salvar, sem gerar link de aprovação
      if (linkModalTipo === "brutos") {
      toast.success(copy.rawUploaded)
        setShowLinkModal(false)
        setLinkModalFile(null)
        setUrlVideoInput("")
        mutate()
        return
      }

      // Final: gerar link de aprovação + mover status
      const res = await fetch("/api/aprovacao-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 30 dias, não 7.
        //
        // Sete dias não cabem no ciclo real: o cliente viaja, o material fica
        // para a semana seguinte, e quando ele abre o link já morreu. Em
        // 17/08/2026, 44 das 49 aprovações pendentes estavam expiradas — a mais
        // antiga esperando desde abril. Cada uma dessas é um vídeo pronto que
        // não vira publicação.
        //
        // O texto que vai no WhatsApp já dizia "válido por 30 dias" quando o
        // valor não era informado: a tela mandava 7 e prometia 30.
        body: JSON.stringify({ demandaId: id, urlVideo: videoUrl, expiresInDays: 30 }),
      })
      const text = await res.text()
      let json: { ok?: boolean; link?: string; error?: string } = {}
      try { json = JSON.parse(text) } catch { /* body não é JSON */ }
      if (!res.ok) throw new Error(json.error ?? (text.slice(0, 200) || `Erro HTTP ${res.status}`))
      setLinkGerado(json.link ?? "")
      // Enviado: a aba Aprovação aparece, e é lá que a peça passa a ser acompanhada.
      setDetailTab("aprovacao")

      await fetch(`/api/demandas/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusInterno: "revisao_pendente", origem: "manual" }),
      })

      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar link")
    } finally {
      setGerandoLink(false)
    }
  }

  // ── Excluir link de vídeo ────────────────────────────────────────────────
  // ── Confirmação de videomaker para cobertura ────────────────────────────
  const [confirmandoVM, setConfirmandoVM] = useState(false)
  async function confirmarVideomaker(aceite: boolean) {
    setConfirmandoVM(true)
    try {
      const novoStatus = aceite ? "videomaker_aceitou" : "videomaker_recusou"
      await fetch(`/api/demandas/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusInterno: novoStatus, origem: "manual" }),
      })
      if (!aceite) {
        // Liberar vaga do videomaker
        await fetch(`/api/demandas/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videomakerId: null }),
        })
        toast.success("Videomaker recusou. Demanda aguardando novo videomaker.")
      } else {
        toast.success("Confirmado! Videomaker aceito.")
      }
      mutate()
    } catch {
      toast.error("Erro ao atualizar confirmação")
    } finally { setConfirmandoVM(false) }
  }

  // ── Aprovação de demanda externa ─────────────────────────────────────────
  const [aprovandoDemanda, setAprovandoDemanda] = useState(false)
  const [recusando, setRecusando] = useState(false)
  const [motivoRecusa, setMotivoRecusa] = useState("")

  async function aprovarDemanda() {
    setAprovandoDemanda(true)
    try {
      const res = await fetch(`/api/demandas/${id}/aprovar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "aprovar" }),
      })
      const err = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((err as { error?: string }).error ?? "Erro ao aprovar")
      toast.success("Demanda aprovada! Solicitante notificado.")
      mutate()
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro") }
    finally { setAprovandoDemanda(false) }
  }

  async function recusarDemanda() {
    if (!motivoRecusa.trim()) return
    setAprovandoDemanda(true)
    try {
      const res = await fetch(`/api/demandas/${id}/aprovar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "recusar", motivo: motivoRecusa }),
      })
      const err = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((err as { error?: string }).error ?? "Erro ao recusar")
      toast.success("Demanda recusada. Solicitante notificado.")
      setRecusando(false)
      setMotivoRecusa("")
      mutate()
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro") }
    finally { setAprovandoDemanda(false) }
  }

  // ── Quick Brutos (sem editMode) ──────────────────────────────────────────
  const [quickBrutosInput, setQuickBrutosInput] = useState("")
  const [showQuickBrutos, setShowQuickBrutos] = useState(false)
  const [savingBrutos, setSavingBrutos] = useState(false)

  // ── Converter em Evento de Cobertura ────────────────────────────────────
  const [convertendoEvento, setConvertendoEvento] = useState(false)
  async function converterEmEvento() {
    if (!confirm("Criar um Evento de Cobertura a partir desta demanda?\n\nOs dados (título, local, data, videomaker) serão copiados para o novo evento.")) return
    setConvertendoEvento(true)
    try {
      const res = await fetch(`/api/demandas/${id}/converter-evento`, { method: "POST" })
      const json = await res.json().catch(() => ({} as { cobertura?: { id: string }; error?: string }))
      if (!res.ok) throw new Error(json.error ?? "Erro ao converter")
      toast.success("Evento criado. Abrindo o evento…")
      mutate()
      setTimeout(() => router.push(`/coberturas/${json.cobertura.id}`), 1200)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao converter em evento")
      setConvertendoEvento(false)
    }
  }

  // ── Pastas de Cobertura ──────────────────────────────────────────────────
  const [editingFolder, setEditingFolder] = useState<"brutos" | "final" | null>(null)
  const [folderBrutosInput, setFolderBrutosInput] = useState("")
  const [folderFinalInput, setFolderFinalInput] = useState("")
  const [savingFolder, setSavingFolder] = useState(false)
  async function salvarFolder(campo: "linkFolderBrutos" | "linkFolderFinal") {
    const value = campo === "linkFolderBrutos" ? folderBrutosInput : folderFinalInput
    if (!value.trim()) return
    setSavingFolder(true)
    try {
      await fetch(`/api/demandas/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [campo]: value.trim() }),
      })
      toast.success("Link da pasta salvo!")
      setEditingFolder(null)
      mutate()
    } catch {
      toast.error("Erro ao salvar link da pasta")
    } finally { setSavingFolder(false) }
  }
  async function salvarQuickBrutos() {
    if (!quickBrutosInput.trim()) return
    setSavingBrutos(true)
    try {
      await fetch(`/api/demandas/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkBrutos: quickBrutosInput.trim() }),
      })
      toast.success(copy.rawSaved)
      setShowQuickBrutos(false)
      setQuickBrutosInput("")
      mutate()
    } catch {
      toast.error("Erro ao salvar link")
    } finally { setSavingBrutos(false) }
  }

  async function deleteVideoLink(tipo: "brutos" | "final", arquivoId?: string) {
    if (!confirm(`Remover ${tipo === "brutos" ? copy.rawRemoveConfirm : copy.finalRemoveConfirm}?`)) return
    try {
      const salvo = await fetch(`/api/demandas/${id}/upload-video`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: null, tipo, ...(arquivoId ? { arquivoId } : {}) }),
      })
      if (!salvo.ok) throw new Error("Não foi possível registrar o arquivo. Tente novamente.")
      if (tipo === "brutos") setLinkBrutos("")
      else setLinkFinal("")
      toast.success(copy.finalRemoved)
      mutate()
    } catch {
      toast.error(copy.finalRemoveError)
    }
  }

  // ── Não abriu ─────────────────────────────────────────────────────────────
  // Card apagado, ou fora do escopo da pessoa: a API responde 404 nos dois casos,
  // e antes a tela ficava girando para sempre.
  if (!demanda && erroAoAbrir) {
    const aviso = <p className="text-sm text-zinc-400">Esta demanda não existe ou não está entre as suas.</p>
    if (mode === "modal") {
      return (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-5 py-4">{aviso}</div>
        </div>
      )
    }
    return (
      <>
        <Header title="Demanda não encontrada" />
        <div className="flex-1 flex items-center justify-center">{aviso}</div>
      </>
    )
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (!demanda) {
    if (mode === "modal") {
      return (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
          <div className="animate-spin w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full" />
        </div>
      )
    }
    return (
      <>
        <Header title="Carregando..." />
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full" />
        </div>
      </>
    )
  }

  // ── Link público de acompanhamento (somente leitura, revogável) ───────────
  // Sem edição local, o estado vem da própria demanda — assim reabrir o modal
  // mostra "Link ativo" para quem já compartilhou antes.
  // Quem precisa agir agora — derivado do estado, como tudo no módulo de Jobs.
  // Fica aqui, e não no topo do componente, porque é função pura e `demanda` já
  // existe a partir deste ponto: calcular antes exigiria um fallback falso.
  const responsavelDoJob = ehCobertura ? vezNaGravacao(demanda) : responsavelAtual(demanda)

  const linkPublico =
    linkPublicoLocal !== undefined
      ? linkPublicoLocal
      : demanda.publicTokenAtivo && demanda.publicToken
        ? `${typeof window !== "undefined" ? window.location.origin : ""}/d/${demanda.publicToken}`
        : null

  async function compartilhar(rotacionar = false) {
    setCompartilhando(true)
    try {
      const res = await fetch(`/api/demandas/${demanda.id}/compartilhar${rotacionar ? "?rotacionar=1" : ""}`, { method: "POST" })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? "Erro ao gerar link")
      setLinkPublicoLocal(j.link)
      await navigator.clipboard.writeText(j.link).catch(() => null)
      toast.success(rotacionar ? "Novo link gerado e copiado (o anterior parou de funcionar)" : "Link copiado!")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar link")
    } finally {
      setCompartilhando(false)
    }
  }

  async function revogarLink() {
    if (!confirm("Revogar o link? Quem já recebeu deixa de conseguir abrir.")) return
    setCompartilhando(true)
    try {
      const res = await fetch(`/api/demandas/${demanda.id}/compartilhar`, { method: "DELETE" })
      if (!res.ok) throw new Error((await res.json()).error ?? "Erro ao revogar")
      setLinkPublicoLocal(null)
      toast.success("Link revogado.")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao revogar")
    } finally {
      setCompartilhando(false)
    }
  }

  const acoes = (
    <div className="flex items-center gap-2">
      {editMode ? (
        <>
          <button onClick={cancelarEdicao} className="flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200 border border-zinc-700 px-3 py-1.5 rounded-lg hover:bg-zinc-800">
            <X className="w-3.5 h-3.5" /> Cancelar
          </button>
          <button onClick={salvar} disabled={saving} className="flex items-center gap-1.5 text-sm bg-purple-600 text-white px-3 py-1.5 rounded-lg hover:bg-purple-700 disabled:opacity-50">
            <Save className="w-3.5 h-3.5" /> {saving ? "Salvando..." : "Salvar"}
          </button>
        </>
      ) : (
        <>
          {podeExcluir && (
            <button onClick={excluirDemanda} className="flex items-center gap-1.5 text-sm border border-red-500/30 text-red-400 px-3 py-1.5 rounded-lg hover:bg-red-500/10">
              <Trash2 className="w-3.5 h-3.5" /> Excluir
            </button>
          )}
          {podeEditar && (
            linkPublico ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => { navigator.clipboard.writeText(linkPublico); toast.success("Link copiado!") }}
                  title={linkPublico}
                  className="flex items-center gap-1.5 text-sm border border-emerald-700/50 text-emerald-300 px-3 py-1.5 rounded-lg hover:bg-emerald-500/10"
                >
                  <Link2 className="w-3.5 h-3.5" /> Link ativo
                </button>
                <button
                  onClick={revogarLink}
                  disabled={compartilhando}
                  title="Revogar o link"
                  className="p-1.5 text-zinc-500 hover:text-red-400 rounded-lg hover:bg-zinc-800 disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => compartilhar(false)}
                disabled={compartilhando}
                title="Gerar link de acompanhamento (somente leitura) para enviar a alguém de fora"
                className="flex items-center gap-1.5 text-sm border border-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-50"
              >
                <Link2 className="w-3.5 h-3.5" /> {compartilhando ? "Gerando..." : "Compartilhar"}
              </button>
            )
          )}
          {/* Converter em Job: a MESMA demanda passa para a esteira de coberturas.
              Nada é duplicado — muda só a classificação que o quadro de Jobs lê.
              Só aparece para audiovisual que ainda não é cobertura; Growth tem
              outro quadro e outro time. */}
          {/* Com videomaker escalado quem decide o quadro é o contrato dele
              (interno fica em Demandas): converter não mudaria nada. */}
          {podeEditar && !isGrowth && !ehCobertura && !demanda.videomaker && (
            <button
              onClick={converterEmJob}
              disabled={convertendo}
              title="Move esta demanda para Gravações Externas (cobertura). O registro é o mesmo."
              className="flex items-center gap-1.5 text-sm border border-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-50"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" /> {convertendo ? "Convertendo..." : "Converter em gravação externa"}
            </button>
          )}
          {/* O caminho de volta, no mesmo lugar do "Converter em Job": o Job
              criado ou aprovado por engano vai para Demandas. Abre a prévia no
              topo do Pedido, com o bloqueio (videomaker, convite aceito, custo)
              antes do clique. Decidir a esteira é de gestão. */}
          {podeGerenciar && ehCobertura && (
            <button
              onClick={abrirMoverParaDemandas}
              title="Este card não é uma gravação externa? Ele vai para o quadro de Demandas. O registro é o mesmo."
              className="flex items-center gap-1.5 text-sm border border-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg hover:bg-zinc-800"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" /> Mover para Demandas
            </button>
          )}
          {podeEditar && (
            <button onClick={() => setEditMode(true)} className="flex items-center gap-1.5 text-sm border border-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg hover:bg-zinc-800">
              <Pencil className="w-3.5 h-3.5" /> Editar
            </button>
          )}
          {mode === "page" && (
            <button onClick={() => router.back()} className="flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
              <ArrowLeft className="w-4 h-4" /> Voltar
            </button>
          )}
        </>
      )}
    </div>
  )

  // Prévia da aprovação (Growth): artes finais + copy dos detalhes de entrega
  const artesPrevia = ((demanda.arquivos ?? []) as Array<{ tipoArquivo: string; url: string; sequencia: number | null }>)
    .filter((a) => a.tipoArquivo === "final")
    .sort((a, b) => (a.sequencia ?? 0) - (b.sequencia ?? 0))
    .map((a) => a.url)
  // Sem a descrição como reserva. A caixa "Copy / legenda" repetia o briefing
  // inteiro quando a demanda não tinha copy gravada — o briefing já está em
  // Pedido, e aqui ele se passava pelo texto que vai no ar.
  const copyPrevia = extrairCopy(
    demanda.detalhesEntrega as Record<string, unknown> | null | undefined,
    null
  )

  // A última versão enviada e quem pode decidir sobre ela — o servidor resolve
  // a régua (lib/quem-aprova.ts), a tela só obedece.
  const ultimaEntrega = (data?.ultimaEntrega ?? null) as {
    token: string; status: string; comentario: string | null; aprovadoPor: string | null; updatedAt: string
  } | null
  // O ajuste que espera a nova versão (lib/ajuste-da-entrega.ts): a mesma regra
  // do selo no quadro. Vale também se alguém arrastou o card dentro da Edição.
  const ajusteNoTopo = ajusteEmAberto({ statusInterno: demanda.statusInterno, ultima: ultimaEntrega })
  const quemFazAPeca = ((isGrowth ? demanda.designer?.nome : demanda.editor?.nome) || demanda.responsavel?.nome || null) as string | null
  function irAoMomento(segundos: number) {
    setDetailTab("aprovacao")
    requestAnimationFrame(() => irPara(videoAprovacaoRef.current, segundos))
  }
  const solicitanteNome = (demanda.nomeSolicitante || demanda.solicitante?.nome || "quem pediu") as string

  // A mesma tela do link do cliente, embutida: prévia tocando, Aprovar e Pedir
  // ajuste. Quem fez a peça vê o status e o que voltou, sem os botões.
  const aprovacaoPorDentro = ultimaEntrega ? (
    <section aria-label="Aprovação da entrega" className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-4">
      <div className={surface.sectionHead}><h2 className={surface.sectionTitle}><CheckCircle2 aria-hidden /> {copy.approvalTitle}</h2></div>
      <AprovacaoEntrega
        key={ultimaEntrega.token}
        token={ultimaEntrega.token}
        modo="equipe"
        demandaId={demanda.id}
        podeDecidir={!!data?.podeAprovarEntrega}
        porQueNaoDecide={souResponsavel
          ? `Você fez esta peça, então não aprova a própria entrega. Quem decide é ${solicitanteNome}, a social dona do pedido, gestor ou admin — ou o cliente pelo link. Se pedirem ajuste, ele aparece aqui e no topo.`
          : `Aguardando a aprovação de ${solicitanteNome} (ou do cliente pelo link).`}
        refVideo={isGrowth ? undefined : videoAprovacaoRef}
        onRespondido={() => mutate()}
      />
    </section>
  ) : null

  // Prévia antes do primeiro envio (Growth): as artes e a copy, com o botão de
  // mandar para aprovação. Depois do envio, quem mostra é a aprovação embutida.
  const entregaGrowth = isGrowth && !ultimaEntrega ? (
              <section aria-label="Prévia da entrega Growth" className={cn("bg-zinc-900/50 rounded-xl border border-zinc-800 p-4", surface.growthDelivery)}>
                <div className={surface.sectionHead}><h2 className={surface.sectionTitle}>Entrega · prévia do criativo</h2></div>
                <div className={surface.growthDeliveryGrid}>
                  <ArteViewer artes={artesPrevia} />
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <InlineEdit
                          value={demanda.titulo ?? ""}
                          canEdit={podeEditar}
                          tipo="text"
                          placeholder="Sem título"
                          onSave={(v) => salvarCampo({ titulo: v })}
                          display={<span className="text-lg font-bold text-zinc-100 leading-tight">{demanda.titulo || "Sem título"}</span>}
                        />
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 flex-wrap mt-1">
                          <span className="px-2 py-0.5 rounded-full bg-zinc-800">{demanda.tipoVideo}</span>
                          {rotuloInstitucional(demanda) && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-200">🏷️ {rotuloInstitucional(demanda)}</span>
                          )}
                          {demanda.produtos?.[0]?.produto?.nome && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300"><Package className="w-3 h-3" /> {demanda.produtos[0].produto.nome}</span>
                          )}
                          {demanda.linhaProjetoRef?.nome && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300">{demanda.linhaProjetoRef.nome}</span>
                          )}
                        </div>
                      </div>
                      <StatusBadge status={demanda.statusInterno} isGrowth={isGrowth} />
                    </div>

                    {copyPrevia && (
                      <div className={surface.copyBox}>
                        <div>
                          <p className={surface.subTitle} style={{ marginBottom: 0 }}>Copy / legenda</p>
                          <button type="button" onClick={() => { navigator.clipboard.writeText(copyPrevia); setCopiado(true); setTimeout(() => setCopiado(false), 1500) }} className={surface.btnGhost}>
                            {copiado ? <><Check className="w-4 h-4" aria-hidden /> Copiado</> : <><Copy className="w-4 h-4" aria-hidden /> Copiar</>}
                          </button>
                        </div>
                        <p>{copyPrevia}</p>
                      </div>
                    )}

                    {/* Ação de aprovação — única e clara */}
                    {artesPrevia.length === 0 ? (
                      <p className={surface.hint}>
                        Envie a arte final logo abaixo para gerar o link do cliente.
                      </p>
                    ) : (
                      <button type="button" onClick={() => abrirModalUpload("final")} className={cn(surface.btnPrimary, surface.btnWide)}>
                        <Send className="w-4 h-4" aria-hidden /> Enviar para aprovação
                      </button>
                    )}
                  </div>
                </div>
              </section>
  ) : null

  const corpo = (
    <>
      <FaixaEspelho espelho={espelho} />
      <div className={surface.detailHeading}>
        {ehCobertura ? (
          // Na gravação, o título é quem recebe a gravação, como no quadro.
          <>
            <h1>{demanda.clienteFinalNome?.trim() || demanda.titulo || "Sem cliente"}</h1>
            <p>{[rotuloDoTipoDeGravacao(demanda.tipoGravacao), demanda.codigo].filter(Boolean).join(" · ")}</p>
          </>
        ) : (
          <>
            <h1><InlineEdit value={demanda.titulo ?? ""} canEdit={podeEditar} tipo="text" placeholder="Sem título" onSave={(v) => salvarCampo({ titulo: v })} display={<span>{demanda.titulo || "Sem título"}</span>} /></h1>
            <p>{statusLabel(demanda.statusInterno, isGrowth)} · {demanda.codigo}</p>
          </>
        )}
        {ajusteNoTopo && (
          <section className={surface.ajustePedido} aria-label="Ajuste pedido">
            <strong>
              Ajuste pedido por {ajusteNoTopo.pedidoPor}
              {" · "}{format(new Date(ajusteNoTopo.quando), "dd/MM 'às' HH:mm", { locale: ptBR })}
            </strong>
            <p><TextoComMomentos texto={ajusteNoTopo.comentario} onIr={isGrowth ? undefined : irAoMomento} /></p>
            {!isGrowth && /\[\d/.test(ajusteNoTopo.comentario) && <small>Toque no tempo para ver o momento no vídeo.</small>}
            {/* O que falta, dito por extenso: quem cuida do quadro e quem faz a
                peça leem a mesma frase (Giovani, 16/12/2026). */}
            <p className={surface.ajusteFalta}>
              <b>O que falta:</b>{" "}
              {quemFazAPeca ? `${quemFazAPeca} mandar` : "mandar"} a nova versão{isGrowth ? " da arte" : " do vídeo"} com este ajuste.
              {" "}A versão reprovada já saiu das entregas{isGrowth ? "" : " (fica em Aprovação, para comparar)"}.
              {" "}Depois, {solicitanteNome} aprova ou pede outro ajuste.
            </p>
          </section>
        )}
        {/* Gravação externa: a linha do tempo da ficha faz o papel desta faixa. */}
        {!ehCobertura && <section className={surface.nextAction}>
          <strong>Próxima ação: {ehCobertura ? acaoDaGravacao(demanda, hojeEmSaoPaulo()) : proximaAcao(demanda)}</strong>
          <p>O andamento acompanha as ações registradas neste card. Aprovar uma entrega não registra sua publicação.</p>
          {demanda.statusInterno === "impedimento" && demanda.motivoImpedimento && (
            <p className={surface.motivo}><b>Motivo do impedimento:</b> {demanda.motivoImpedimento}</p>
          )}
          <div className={surface.nextActionRow}>
            {podeEnviarAgora && (
              <button type="button" className={surface.nextActionGo} data-principal onClick={() => abrirModalUpload("final")}>
                <Send size={15} aria-hidden="true" /> {ajusteNoTopo || demanda.statusInterno === "ajuste_solicitado" ? "Enviar nova versão" : copy.sendApprovalButton}
              </button>
            )}
            {lugarDaAcao && detailTab !== lugarDaAcao && (
              <button type="button" className={surface.nextActionGo} onClick={() => irParaAcao(lugarDaAcao)}>
                Ir para {LUGAR_LABEL[lugarDaAcao]} <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </section>}
        {/* Gravação externa não tem abas (Giovani, 29/10/2026): a ficha é o card,
            e arquivos, conversa e histórico ficam recolhidos no fim. */}
        {!ehCobertura && <nav className={surface.detailTabs} aria-label="Seções da demanda">
          {abas.map((key) => (
            <button key={key} type="button" aria-pressed={detailTab === key} onClick={() => setDetailTab(key)}>{ABA_LABEL[key]}</button>
          ))}
        </nav>}
      </div>
      <main className={cn("flex-1 p-6 grid grid-cols-1 gap-6 lg:grid-cols-3 max-w-6xl mx-auto w-full", surface.tabContent)}>
        {/* ── Coluna principal ────────────────────────────────────────────── */}
        <div className={cn("space-y-5", ehCobertura ? "lg:col-span-3" : "lg:col-span-2")}>

          <div hidden={detailTab !== "pedido"} className={surface.tabSection}>
          {/* ── Camada de Job (cobertura) ───────────────────────────────────
              Um Job É esta demanda, classificada como cobertura — mesmo
              registro, mesmo id. Antes havia uma tela separada em /jobs/[id]
              só para mostrar isto, e ela não editava nada. Agora o que é
              próprio do Job mora aqui, e o resto da tela (editar, anexar,
              atribuir videomaker, checklist, comentários) vem de graça.

              De quem é a bola e qual é a próxima ação são derivados do estado
              (lib/job-fase.ts), nunca digitados. §32 pede a etapa escrita, não
              só pintada. */}
          {ehCobertura && (
            <>
              <TransferirParaDemandas
                jobId={demanda.id}
                codigo={demanda.codigo}
                aberto={moverAberto}
                onFechar={() => setMoverAberto(false)}
              />
              {envioWhatsapp === "entrega" && (
                <EnviarParaWhatsapp aberto onFechar={() => setEnvioWhatsapp(null)} demandaId={demanda.id} link="entrega"
                  telefoneDoCard={demanda.clienteFinalTelefone} nomeDoCard={demanda.clienteFinalNome} onEnviado={() => mutate()} />
              )}
              {/* A ficha da gravação: linha do tempo, a faixa "Agora", o bloco
                  "Arquivos" (o material, a nota do videomaker e os documentos) e
                  quando, onde, quem vai e para quem — antes do briefing. A etapa
                  está na trilha; o rodapé diz de quem é a vez. */}
              <FichaDoJob
                job={demanda}
                podeEditar={podeEditar}
                onSalvar={salvarCampo}
                onEscalar={escalarVideomaker}
                podeGerenciar={podeGerenciar}
                gruposVideomaker={gruposCaptacao}
                onTrocarVideomaker={(v) => atribuirRapido("videomakerId", v)}
                onEnviarWhatsapp={() => setEnvioWhatsapp("entrega")}
                onAvancar={avancarGravacao}
                onConfirmarVideomaker={(aceite) => void confirmarVideomaker(aceite)}
                onAtualizar={() => mutate()}
                onEnviarArquivo={enviarArquivoDaGravacao}
                onLinkPublico={garantirLinkPublico}
                onRegistrarVideo={registrarVideoDaGravacao}
                onRemoverVideo={removerVideoDaGravacao}
                documentos={documentosDoCard(true)}
                rodape={<>
                  <span>
                    <span className="text-zinc-600">Vez de </span>
                    {responsavelDoJob.nome ?? responsavelDoJob.papel}
                    {responsavelDoJob.nome && <span className="text-zinc-600"> · {responsavelDoJob.papel}</span>}
                  </span>
                </>}
              >
                {/* As ações objetivas do videomaker (§13). O componente decide
                    sozinho o que cabe no estado atual, e some quando a bola não
                    é dele — quem não é o videomaker do job não vê nada. */}
                {souOVideomakerDoJob && (
                  <AcoesVideomaker
                    jobId={demanda.id}
                    statusInterno={demanda.statusInterno}
                    captacaoIniciada={captacaoIniciada(demanda.historicos)}
                    onExecutado={() => mutate()}
                  />
                )}
                {/* Quem a empresa parceira escolheu para a gravação (o X da GH). */}
                {!souOVideomakerDoJob && data?.souExecutorDoEspelho && (
                  <AcoesDoExecutor
                    jobId={demanda.id}
                    statusInterno={demanda.statusInterno}
                    captacaoIniciada={captacaoIniciada(demanda.historicos)}
                    pedeVideo={demanda.edicaoPor === "videomaker"}
                    temBrutos={!!demanda.linkBrutos}
                    temVideo={!!demanda.linkFinal}
                    onExecutado={() => mutate()}
                  />
                )}
              </FichaDoJob>
            </>
          )}

          {isGrowth ? (
            <>

              <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
                <Briefing key={demanda.id} texto={demanda.descricao ?? ""} podeEditar={podeEditar} onSalvar={(v) => salvarCampo({ descricao: v })} />
              </div>
            </>
          ) : (
          <Recolhivel ativo={ehCobertura} titulo="Descrição do pedido" aberto>
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-6 space-y-5">
            <Briefing key={demanda.id} texto={demanda.descricao ?? ""} podeEditar={podeEditar} onSalvar={(v) => salvarCampo({ descricao: v })} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm border-t border-zinc-800 pt-4">
              <div className="flex items-center gap-2 text-zinc-400">
                <Video className="w-4 h-4 text-zinc-500" />
                <span className="text-zinc-500">Tipo:</span>
                <span className="font-medium text-zinc-200">{demanda.tipoVideo}</span>
              </div>
              {demanda.formato && (
                <div className="flex items-center gap-2 text-zinc-400">
                  <Film className="w-4 h-4 text-zinc-500" />
                  <span className="text-zinc-500">Formato:</span>
                  <span className="font-medium text-zinc-200">
                    {demanda.formato}
                    <span className="ml-1 text-zinc-500">
                      {demanda.formato === "9:16" ? "vertical" : demanda.formato === "16:9" ? "horizontal" : ""}
                    </span>
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2 text-zinc-400">
                <User className="w-4 h-4 text-zinc-500" />
                <span className="text-zinc-500">Departamento:</span>
                <span className="font-medium text-zinc-200 capitalize">{demanda.departamento}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-zinc-500" />
                <span className="text-zinc-500">Cidade:</span>
                <InlineEdit
                  value={demanda.cidade ?? ""}
                  canEdit={podeEditar}
                  tipo="text"
                  placeholder="—"
                  onSave={(v) => salvarCampo({ cidade: v })}
                  display={<span className="font-medium text-zinc-200">{demanda.cidade || "—"}</span>}
                />
              </div>
              {editMode && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-zinc-500" />
                  <span className="text-zinc-500">Local de gravação:</span>
                  <input value={localGravacao} onChange={e => setLocalGravacao(e.target.value)}
                    className="flex-1 bg-transparent border-b border-zinc-600 focus:outline-none focus:border-purple-500 text-sm px-1 text-zinc-200" />
                </div>
              )}
            </div>
          </div>
          </Recolhivel>
          )}

          {isGrowth && demanda.detalhesEntrega && Object.keys(demanda.detalhesEntrega).length > 0 && (
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
              <div className={surface.sectionHead}>
                <h2 className={surface.sectionTitle}><FileText aria-hidden /> Detalhes do criativo</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Object.entries(demanda.detalhesEntrega)
                  .filter(([, value]) => value !== null && value !== undefined && value !== "")
                  .map(([key, value]) => (
                    <div key={key} className="rounded-xl border border-zinc-800 bg-zinc-950/30 px-3.5 py-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                        {formatDetailLabel(key)}
                      </p>
                      <p className="mt-1.5 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words select-text">
                        {formatDetailValue(value)}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* ── Banner: pedido aguardando aprovação ─────────────────────────
              Diz o que foi pedido — Job (videomaker externo) ou Demanda — e
              para que quadro a aprovação leva, para ninguém aprovar no escuro.
              Desde 28/10/2026 só pedido de fora chega aqui; "via formulário
              público" saiu porque o pedido antigo, feito por dentro, também
              aparecia com essa frase. */}
          {demanda.statusInterno === "aguardando_aprovacao_interna" && !editMode && (
            <div className={surface.notice}>
              <p>
                <Inbox aria-hidden />
                {ehCobertura ? "Pedido de videomaker (gravação externa) aguardando aprovação" : "Demanda aguardando aprovação"}
              </p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Pedida por{" "}
                <strong className="text-zinc-300">
                  {demanda.nomeSolicitante ?? demanda.solicitante?.nome ?? "solicitante externo"}
                </strong>
                . Aprovar leva para {ehCobertura ? "Gravações Externas" : "o quadro de Demandas"}. Se está no lugar errado, use{" "}
                {ehCobertura ? "“Mover para Demandas”" : "“Converter em gravação externa”"} no topo antes de aprovar. Ou recuse com um motivo.
              </p>
              {recusando && (
                <textarea
                  value={motivoRecusa}
                  onChange={e => setMotivoRecusa(e.target.value)}
                  placeholder="Motivo da recusa (será comunicado ao solicitante via WhatsApp)"
                  rows={2}
                  className={cn(surface.input, "resize-none")}
                />
              )}
              <div className="flex gap-2 flex-wrap">
                {!recusando ? (
                  <>
                    <button
                      type="button"
                      onClick={aprovarDemanda}
                      disabled={aprovandoDemanda}
                      className={surface.btnPrimary}
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden /> {ehCobertura ? "Aprovar gravação" : "Aprovar demanda"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecusando(true)}
                      className={surface.btnDanger}
                    >
                      <X className="w-4 h-4" aria-hidden /> Recusar
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={recusarDemanda}
                      disabled={aprovandoDemanda || !motivoRecusa.trim()}
                      className={surface.btnDanger}
                    >
                      <XCircle className="w-4 h-4" aria-hidden /> Confirmar recusa
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRecusando(false); setMotivoRecusa("") }}
                      className={surface.btnGhost}
                    >
                      Cancelar
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ── Checklist ─────────────────────────────────────────────────── */}
          {/* Na gravação externa, o que levar está na ficha ("Levar"). */}
          {!ehCobertura && (
            <ChecklistSection
              demandaId={id as string}
              podeMexer={podeEditar || souResponsavel}
              podeMarcar={podeEditar || souResponsavel || (!!dataMe?.id && (demanda.videomaker?.usuarioId === dataMe.id || demanda.socialId === dataMe.id))}
            />
          )}
          </div>
          {/* ── Equipe e contexto: deixou de ser aba, fica embaixo do Pedido ── */}
          <div id={`equipe-${id}`} hidden={detailTab !== "pedido"} className={cn(surface.tabSection, surface.grupo)}>
          <h2 className={surface.grupoTitulo}>Equipe e contexto</h2>
          {/* ── Produto & Classificação ─────────────────────────────────── */}
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
            <div className={surface.sectionHead}>
              <h2 className={surface.sectionTitle}><Package aria-hidden /> Produto e classificação</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Equipamento | Institucional: só para a empresa que tem marca
                  cadastrada (tabela marcas, nomes das pastas do Drive). */}
              {marcas.length > 0 && (
                <div className="sm:col-span-2">
                  <label htmlFor={`foco-${id}`} className="block text-xs text-zinc-500 mb-1.5">Do que é o vídeo</label>
                  <select
                    id={`foco-${id}`}
                    disabled={!podeEditar}
                    value={focoDe(demanda.foco) === "institucional" && demanda.marcaId ? demanda.marcaId : ""}
                    onChange={async (e) => {
                      const marcaId = e.target.value
                      try {
                        await salvarCampo(marcaId ? { foco: "institucional", marcaId } : { foco: "equipamento" })
                      } catch (err) {
                        toast.error(mensagemDeErro(err, "Não foi possível salvar."))
                      }
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/30 text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">Equipamento</option>
                    {marcas.map((m) => <option key={m.id} value={m.id}>Institucional · {m.nome}</option>)}
                  </select>
                </div>
              )}
              {/* Produto */}
              <div>
                <label className="block text-xs text-zinc-500 mb-1.5">
                  {editMode ? "Produto vinculado" : "Equipamentos / produtos"}
                </label>
                {editMode ? (
                  <select
                    disabled={!podeEditar}
                    value={produtoId}
                    onChange={e => setProdutoId(e.target.value)}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/30 text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">— Sem produto —</option>
                    {produtos.map(p => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                  </select>
                ) : (
                  /* Vários equipamentos. O <select> único mandava um id só, e a rota
                     substitui o conjunto — os demais equipamentos eram apagados. */
                  <SelecaoChips
                    valores={produtosAtuais}
                    disabled={!podeEditar}
                    salvando={salvandoProdutos}
                    vazio="— Sem produto —"
                    rotuloAdicionar="+ Adicionar equipamento…"
                    opcoes={produtos.map(p => ({ value: p.id, label: p.nome }))}
                    onChange={async (novos) => {
                      setSalvandoProdutos(true)
                      try {
                        const r = await fetch(`/api/demandas/${id}/produto`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ produtoIds: novos }),
                        })
                        if (!r.ok) throw await erroDaResposta(r, "Não foi possível vincular o equipamento.")
                        await mutate()
                      } catch (e) {
                        toast.error(mensagemDeErro(e, "Não foi possível vincular o equipamento."))
                      } finally {
                        setSalvandoProdutos(false)
                      }
                    }}
                  />
                )}
                {!editMode && demanda.produtos?.[0] && (
                  <p className="text-xs text-green-400 mt-1 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {demanda.produtos[0].produto?.nome}
                  </p>
                )}
              </div>

              {/* Classificação B2B/B2C */}
              <div>
                <label className="block text-xs text-zinc-500 mb-1.5">Classificação</label>
                <select
                  disabled={!podeEditar}
                  value={editMode ? classificacao : (demanda.classificacao ?? "")}
                  onChange={e => {
                    if (editMode) {
                      setClassificacao(e.target.value)
                    } else {
                      fetch(`/api/demandas/${id}`, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ classificacao: e.target.value || null }),
                      }).then(r => {
                        if (r.ok) { toast.success("Classificação atualizada!"); mutate() }
                        else toast.error("Erro ao atualizar classificação")
                      })
                    }
                  }}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/30 text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="">— Não definido —</option>
                  <option value="b2c">B2C (Consumidor Final)</option>
                  <option value="b2b">B2B (Empresarial)</option>
                </select>
                {!editMode && demanda.classificacao && (
                  <p className="text-xs mt-1 flex items-center gap-1">
                    <span className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                      demanda.classificacao === "b2c" ? "bg-blue-500/20 text-blue-400" : "bg-orange-500/20 text-orange-400"
                    )}>
                      {demanda.classificacao}
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* ── Atribuição de equipe ─────────────────────────────────────── */}
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
            <div className={surface.sectionHead}>
              <h2 className={surface.sectionTitle}><UserCheck aria-hidden /> {copy.teamTitle}</h2>
            </div>
            {isGrowth ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5" /> {copy.responsibleLabel}
                  </p>
                  {/* Vários responsáveis. Antes era um <select> único que mandava
                      `responsavelId`; como setResponsaveis substitui a lista inteira,
                      abrir o card e tocar aqui reduzia 3 responsáveis a 1 sem avisar. */}
                  <SelecaoChips
                    valores={responsaveisAtuais}
                    disabled={!podeEditar}
                    salvando={salvandoResponsaveis}
                    vazio="— Sem responsável —"
                    rotuloAdicionar="+ Adicionar responsável…"
                    opcoes={(dataGrowthResponsaveis?.responsaveis ?? []).map((p) => ({
                      value: p.id,
                      label: p.label ?? `${p.nome}${p.tipo ? ` · ${p.tipo}` : ""}`,
                    }))}
                    onChange={async (novos) => {
                      setSalvandoResponsaveis(true)
                      try {
                        await salvarCampo({ responsavelIds: novos })
                      } catch (e) {
                        toast.error(mensagemDeErro(e, "Não foi possível salvar os responsáveis."))
                      } finally {
                        setSalvandoResponsaveis(false)
                      }
                    }}
                  />
                </div>
                <div>
                  <p className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1">
                    <Package className="w-3.5 h-3.5" /> Linha / Projeto
                  </p>
                  <InlineEdit
                    value={demanda.linhaProjetoRef?.id ?? ""}
                    canEdit={podeEditar}
                    tipo="select"
                    options={[
                      { value: "", label: "— Sem linha/projeto —" },
                      ...(dataLinhasProjetos?.linhas ?? []).map((linha: { id: string; nome: string; ativo: boolean }) => ({
                        value: linha.id,
                        label: `${linha.nome}${linha.ativo ? "" : " · Inativa"}`,
                      })),
                    ]}
                    onSave={(value) => salvarCampo({ linhaProjetoId: value || null })}
                    display={
                      <span className={cn(
                        "block rounded-lg border bg-zinc-950/30 px-3 py-2 min-h-10 text-sm font-medium",
                        demanda.linhaProjetoRef?.nome || demanda.linhaProjeto
                          ? "border-zinc-800 text-zinc-200"
                          : "border-dashed border-zinc-800 text-zinc-500"
                      )}>
                        {demanda.linhaProjetoRef?.nome ?? demanda.linhaProjeto ?? "— Sem linha/projeto —"}
                      </span>
                    }
                  />
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Videomaker */}
              <div>
                <label className="block text-xs text-zinc-500 mb-1.5 flex items-center gap-1">
                  <Clapperboard className="w-3.5 h-3.5" /> Videomaker (Captação)
                </label>
                <EscolhaComBusca
                  disabled={!podeEditar}
                  value={editMode ? videomakerId : (demanda.videomaker ? `vm:${demanda.videomaker.id}` : "")}
                  onChange={(v) => {
                    if (editMode) setVideomakerId(v)
                    else atribuirRapido("videomakerId", v)
                  }}
                  grupos={gruposCaptacao}
                  vazio="— Sem videomaker —"
                  rotuloAtual={demanda.videomaker?.nome}
                  ariaLabel="Videomaker (Captação)"
                  abrirSinal={abrirListaVm}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/30 text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                />
                {demanda.videomaker && !editMode && (
                  <div className="mt-1.5 space-y-1">
                    <p className="text-xs text-green-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {demanda.videomaker.nome}
                      {demanda.videomaker.cidade ? ` · ${demanda.videomaker.cidade}` : ""}
                    </p>
                    {(() => {
                      const escolhido = opcoesCaptacao.find(o => o.value === `vm:${demanda.videomaker!.id}`)
                      return escolhido ? <ScoreRede score={escolhido.score} /> : null
                    })()}
                    {demanda.videomaker.telefone && (
                      <QuickWhatsapp
                        telefone={demanda.videomaker.telefone}
                        nome={demanda.videomaker.nome}
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Editor */}
              <div>
                <label className="block text-xs text-zinc-500 mb-1.5 flex items-center gap-1">
                  <Film className="w-3.5 h-3.5" /> Editor (Pós-produção)
                </label>
                <EscolhaComBusca
                  disabled={!podeEditar}
                  value={editMode ? editorId : (demanda.editor ? `ed:${demanda.editor.id}` : "")}
                  onChange={(v) => {
                    if (editMode) setEditorId(v)
                    else atribuirRapido("editorId", v)
                  }}
                  grupos={gruposEdicao}
                  vazio="— Sem editor —"
                  rotuloAtual={demanda.editor?.nome}
                  ariaLabel="Editor (Pós-produção)"
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/30 text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                />
                {demanda.editor && !editMode && (
                  <div className="mt-1.5 space-y-1">
                    <p className="text-xs text-green-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {demanda.editor.nome}
                      {demanda.editor.especialidade ? ` · ${demanda.editor.especialidade}` : ""}
                    </p>
                    {(demanda.editor.whatsapp || demanda.editor.telefone) && (
                      <QuickWhatsapp
                        telefone={demanda.editor.whatsapp ?? demanda.editor.telefone}
                        nome={demanda.editor.nome}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>

          {/* ── Banner de confirmação de cobertura ──────────────────────── */}
          {/* Na gravação externa a confirmação é o próximo passo da ficha. */}
          {!isGrowth && !ehCobertura && demanda.statusInterno === "videomaker_notificado" && demanda.videomaker && !editMode && (
            <div className={surface.notice}>
              <p>
                <Clock aria-hidden />
                <span>Aguardando confirmação de <strong>{demanda.videomaker.nome}</strong> pelo WhatsApp</span>
              </p>
              <p className="text-xs text-zinc-400">A mensagem foi enviada com local, data e condições de pagamento. Confirme aqui quando o videomaker responder.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => confirmarVideomaker(true)}
                  disabled={confirmandoVM}
                  className={surface.btnPrimary}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden /> Confirmou
                </button>
                <button
                  type="button"
                  onClick={() => confirmarVideomaker(false)}
                  disabled={confirmandoVM}
                  className={surface.btnDanger}
                >
                  <X className="w-4 h-4" aria-hidden /> Recusou
                </button>
              </div>
            </div>
          )}

          </div>
          <div hidden={detailTab !== "aprovacao"} className={surface.tabSection}>
          {aprovacaoPorDentro}
          {entregaGrowth}
          {/* ── Versões enviadas para aprovação ─────────────────────────── */}
          {(!aprovacaoConcluida || (dadosDasAbas?.finaisEnviados ?? 0) > 0 || !!demanda.linkFinal || editMode) && (
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
              {/* Finais — lista de arquivos enviados para aprovação */}
              <div>
                {editMode ? (
                  <LinkField
                    label={copy.finalEditLabel}
                    value={linkFinal}
                    editMode={true}
                    onChange={setLinkFinal}
                  />
                ) : (() => {
                  const videosFinais: ArquivoVideo[] = (demanda.arquivos ?? []).filter(
                    (a: ArquivoVideo) => a.tipoArquivo === "final"
                  )
                  // Fallback: demandas antigas com linkFinal mas sem registros Arquivo
                  const temArquivos = videosFinais.length > 0
                  const temLinkLegado = !temArquivos && !!demanda.linkFinal

                  return (
                    <>
                      <p className={surface.subTitle}>
                        {copy.finalLabel}
                        {videosFinais.length > 0 && <span className={surface.count}>{videosFinais.length}</span>}
                      </p>

                      {temArquivos && (
                        <div className={cn(surface.fileList, "mb-3")}>
                          {videosFinais.map((arq: ArquivoVideo, i: number) => {
                            const externo = !arq.url.startsWith("/") && !arq.url.includes("supabase")
                            const nome = externo ? "Link externo" : nomeParaMostrar(arq.nomeArquivo, i + 1)
                            return (
                              <div key={arq.id} className={surface.fileRow}>
                                {/* A capa do vídeo, quando o envio gerou (Giovani, 05/11/2026); o clique abre o vídeo. */}
                                {arq.thumbnailUrl ? (
                                  <button type="button" onClick={() => setPlayerUrl(arq.url)} aria-label={`${copy.viewAction}: ${nome}`} className="relative shrink-0">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={arq.thumbnailUrl} alt="" className={surface.fileThumb} loading="lazy" />
                                    <span className="absolute inset-0 flex items-center justify-center"><Play className="w-4 h-4 text-white drop-shadow" aria-hidden /></span>
                                  </button>
                                ) : (
                                  <span className={surface.fileBadge}>{String(arq.sequencia ?? 0).padStart(3, "0")}</span>
                                )}
                                <span className={surface.fileName}>
                                  <span title={arq.url}>{nome}</span>
                                  {externo && <span>{arq.url.replace(/^https?:\/\//, "")}</span>}
                                </span>
                                <span className={surface.fileActions}>
                                  <button type="button" onClick={() => setPlayerUrl(arq.url)} title={copy.viewAction} aria-label={copy.viewAction} className={surface.iconBtn}>
                                    <Play aria-hidden />
                                  </button>
                                  {/* Toca a prévia; baixa o original enviado, quando houve conversão */}
                                  <a href={paraDownload(arq.originalUrl ?? arq.url) ?? arq.url} target="_blank" rel="noopener noreferrer"
                                    title={arq.originalUrl ? "Baixar original" : "Baixar"} aria-label={arq.originalUrl ? "Baixar original" : "Baixar"} className={surface.iconBtn}>
                                    <Download aria-hidden />
                                  </a>
                                  <button type="button" onClick={() => { navigator.clipboard.writeText(arq.url); toast.success("Link copiado!") }}
                                    title="Copiar link" aria-label="Copiar link" className={surface.iconBtn}>
                                    <Copy aria-hidden />
                                  </button>
                                  <button type="button" onClick={() => deleteVideoLink("final", arq.id)} title="Remover" aria-label="Remover" className={surface.iconBtn} data-perigo>
                                    <Trash2 aria-hidden />
                                  </button>
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Fallback legado: linkFinal sem registro Arquivo */}
                      {temLinkLegado && (
                        <div className="flex items-center gap-4 mb-3">
                          <button type="button" onClick={() => setPlayerUrl(demanda.linkFinal!)} className={surface.linkBtn}>
                            <Play className="w-3.5 h-3.5" aria-hidden /> {copy.viewAction}
                          </button>
                          <button type="button" onClick={() => deleteVideoLink("final")} className={surface.linkBtn} data-perigo>
                            <Trash2 className="w-3.5 h-3.5" aria-hidden /> Remover
                          </button>
                        </div>
                      )}

                      {/* Enviar outra versão: até o cliente aprovar. */}
                      {!aprovacaoConcluida && <>
                      <button type="button" onClick={() => abrirModalUpload("final")} className={cn(surface.btnPrimary, surface.btnWide)}>
                        <Send className="w-4 h-4" aria-hidden />
                        {videosFinais.length > 0 ? copy.addFinalButton : copy.sendApprovalButton}
                      </button>
                      <p className={cn(surface.hint, "text-center mt-2")}>
                        {videosFinais.length > 0
                          ? `${videosFinais.length} ${copy.finalCountLabel} · cada aprovação gera um link próprio`
                          : copy.progressHint}
                      </p>
                      </>}
                    </>
                  )
                })()}
              </div>
          </div>
          )}
          </div>
          {/* Na gravação externa o material e os documentos ficam no bloco
              "Arquivos" da ficha (Giovani, 05/11/2026): esta aba é de Demandas. */}
          {!ehCobertura && (
          <div hidden={detailTab !== "arquivos"} className={surface.tabSection}>
          {/* ── Arquivos da produção ─────────────────────────────────────── */}
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
            <div className={surface.sectionHead}>
              <h2 className={surface.sectionTitle}><Link2 aria-hidden /> {copy.productionTitle}</h2>
            </div>
            <div className="space-y-6">
              {/* Brutos / materiais: só link, sem upload de arquivo */}
              <div>
                <LinkField
                  label={copy.rawLabel}
                  value={editMode ? linkBrutos : (demanda.linkBrutos ?? "")}
                  editMode={editMode}
                  onChange={setLinkBrutos}
                />
                {!editMode && demanda.linkBrutos && (
                  <button type="button" onClick={() => deleteVideoLink("brutos")} className={cn(surface.linkBtn, "mt-2")} data-perigo>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden /> Remover link
                  </button>
                )}
                {/* Atalho para colar o link sem entrar no modo de edição */}
                {!editMode && !demanda.linkBrutos && (
                  <div className="mt-2">
                    {!showQuickBrutos ? (
                      <button type="button" onClick={() => setShowQuickBrutos(true)} className={surface.linkBtn}>
                        <Upload className="w-3.5 h-3.5" aria-hidden /> {copy.addRaw}
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={quickBrutosInput}
                          onChange={e => setQuickBrutosInput(e.target.value)}
                          onKeyDown={e => e.key === "Enter" && salvarQuickBrutos()}
                          placeholder="Cole o link da pasta ou do arquivo"
                          aria-label={copy.addRaw}
                          className={surface.input}
                          autoFocus
                        />
                        <button type="button" onClick={salvarQuickBrutos} disabled={savingBrutos || !quickBrutosInput.trim()} className={surface.btnPrimary}>
                          {savingBrutos ? "Salvando…" : "Salvar"}
                        </button>
                        <button type="button" onClick={() => { setShowQuickBrutos(false); setQuickBrutosInput("") }} className={surface.iconBtn} aria-label="Cancelar">
                          <X aria-hidden />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {demanda.referencia && (
                <div>
                  <p className={surface.subTitle}>Referências</p>
                  <div className="space-y-1.5">
                    {demanda.referencia.split("\n").filter(Boolean).map((url: string, i: number) => (
                      <a key={i} href={url} target="_blank" rel="noopener noreferrer" className={cn(surface.linkBtn, "max-w-full")}>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden /> <span className="truncate">{url}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── Documentos anexados ─────────────────────────────────────── */}
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
            {documentosDoCard()}
          </div>

          {/* ── Pastas de Cobertura ──────────────────────────────────────── */}
          {demanda.tipoVideo?.toLowerCase().includes("cobertura") && (
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
              <div className={surface.sectionHead}>
                <h2 className={surface.sectionTitle}><FolderOpen aria-hidden /> Pastas da cobertura</h2>
              </div>
              <div className="space-y-3">
                {/* Material Bruto */}
                <div>
                  <p className={surface.subTitle}>Material bruto</p>
                  {demanda.linkFolderBrutos && editingFolder !== "brutos" ? (
                    <div className="flex items-center gap-2">
                      <a href={demanda.linkFolderBrutos} target="_blank" rel="noopener noreferrer" className={surface.linkBtn}>
                        <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" aria-hidden /> Abrir pasta
                      </a>
                      <button onClick={() => { setFolderBrutosInput(demanda.linkFolderBrutos ?? ""); setEditingFolder("brutos") }}
                        className={surface.iconBtn} aria-label="Trocar link da pasta" title="Trocar link da pasta">
                        <Pencil aria-hidden />
                      </button>
                    </div>
                  ) : editingFolder === "brutos" ? (
                    <div className="flex items-center gap-2">
                      <input value={folderBrutosInput} onChange={e => setFolderBrutosInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") salvarFolder("linkFolderBrutos"); if (e.key === "Escape") setEditingFolder(null) }}
                        placeholder="Cole o link da pasta"
                        aria-label="Link da pasta"
                        className={surface.input}
                        autoFocus
                      />
                      <button onClick={() => salvarFolder("linkFolderBrutos")} disabled={savingFolder || !folderBrutosInput.trim()}
                        className={surface.btnPrimary}>
                        {savingFolder ? "Salvando…" : "Salvar"}
                      </button>
                      <button onClick={() => setEditingFolder(null)} className={surface.iconBtn} aria-label="Cancelar">
                        <X aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => { setFolderBrutosInput(""); setEditingFolder("brutos") }}
                      className={surface.linkBtn}>
                      + Adicionar link da pasta
                    </button>
                  )}
                </div>

                {/* Material Pronto */}
                <div>
                  <p className={surface.subTitle}>Material pronto</p>
                  {demanda.linkFolderFinal && editingFolder !== "final" ? (
                    <div className="flex items-center gap-2">
                      <a href={demanda.linkFolderFinal} target="_blank" rel="noopener noreferrer" className={surface.linkBtn}>
                        <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" aria-hidden /> Abrir pasta
                      </a>
                      <button onClick={() => { setFolderFinalInput(demanda.linkFolderFinal ?? ""); setEditingFolder("final") }}
                        className={surface.iconBtn} aria-label="Trocar link da pasta" title="Trocar link da pasta">
                        <Pencil aria-hidden />
                      </button>
                    </div>
                  ) : editingFolder === "final" ? (
                    <div className="flex items-center gap-2">
                      <input value={folderFinalInput} onChange={e => setFolderFinalInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") salvarFolder("linkFolderFinal"); if (e.key === "Escape") setEditingFolder(null) }}
                        placeholder="Cole o link da pasta"
                        aria-label="Link da pasta"
                        className={surface.input}
                        autoFocus
                      />
                      <button onClick={() => salvarFolder("linkFolderFinal")} disabled={savingFolder || !folderFinalInput.trim()}
                        className={surface.btnPrimary}>
                        {savingFolder ? "Salvando…" : "Salvar"}
                      </button>
                      <button onClick={() => setEditingFolder(null)} className={surface.iconBtn} aria-label="Cancelar">
                        <X aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => { setFolderFinalInput(""); setEditingFolder("final") }}
                      className={surface.linkBtn}>
                      + Adicionar link da pasta
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          </div>
          )}
          <div hidden={detailTab !== "pedido"} className={surface.tabSection}>
          {/* ── Converter em Evento ──────────────────────────────────────── */}
          {temEventos && demanda.tipoVideo?.toLowerCase().includes("cobertura") && (
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-5">
              <div className={surface.sectionHead}>
                <h2 className={surface.sectionTitle}><CalendarRange aria-hidden /> Evento de cobertura</h2>
              </div>
              {demanda.coberturaId ? (
                /* Já vinculado */
                <div className="flex items-center justify-between bg-purple-600/10 border border-purple-600/20 rounded-lg px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-purple-400" />
                    <span className="text-sm text-purple-300 font-medium">Evento criado</span>
                  </div>
                  <Link
                    href={`/coberturas/${demanda.coberturaId}`}
                    className="flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300 transition-colors"
                  >
                    Abrir Evento <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              ) : (
                /* Ainda não convertida */
                <div>
                  <p className={cn(surface.hint, "mb-3")}>
                    Converta esta demanda em um evento de cobertura para gerenciar uploads por dia, checklist de equipamentos e relatório de produção.
                  </p>
                  <button
                    type="button"
                    hidden={!(podeEditar || souResponsavel)}
                    onClick={converterEmEvento}
                    disabled={convertendoEvento}
                    className={surface.btnPrimary}
                  >
                    {convertendoEvento
                      ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Criando evento…</>
                      : <><CalendarRange className="w-4 h-4" aria-hidden /> Converter em evento</>
                    }
                  </button>
                </div>
              )}
            </div>
          )}

          </div>
          <div hidden={!ehCobertura && detailTab !== "conversa"} className={surface.tabSection}>
          <Recolhivel ativo={ehCobertura} titulo="Conversa">
          {/* ── Comentários ──────────────────────────────────────────────── */}
          {/* Extraído para componente próprio. A versão anterior lia `c.texto`,
              campo que não existe no modelo (é `comentario`) — os comentários
              apareciam em branco, o que ajuda a explicar as zero utilizações em
              produção. */}
          <Comentarios
            demandaId={id}
            comentarios={demanda.comentarios ?? []}
            onEnviado={() => mutate()}
          />
          </Recolhivel>
          </div>
        </div>

        {/* ── Coluna lateral ──────────────────────────────────────────────── */}
        <div className={cn("space-y-4", ehCobertura && "lg:col-span-3")}>
          <div hidden={detailTab !== "pedido"} className={surface.tabSection}>
          {/* Terceirização: some sozinha quando a empresa não tem parceria. */}
          {podeGerenciar && <EspelhoSecao demandaId={demanda.id} />}
          {/* A gravação chegou porque o videomaker da outra empresa trabalha por esta: a gestão escolhe quem faz. */}
          {souExecutorExterno && espelho?.automatico && (papelAtual === "admin" || papelAtual === "gestor") && (
            <QuemVaiFazer demandaId={demanda.id} nomeDona={espelho.contraparte} />
          )}

          {/* Solicitante — na gravação externa, é o "Pedido por" da ficha. */}
          {!ehCobertura && <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-4">
            <div className={surface.sectionHead}><h2 className={surface.sectionTitle}><User aria-hidden /> Solicitante</h2></div>
            {demanda.nomeSolicitante ? (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center text-green-400 font-bold text-sm">
                  {demanda.nomeSolicitante.charAt(0)}
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-200">{demanda.nomeSolicitante}</p>
                  <p className="text-xs text-zinc-500">Solicitante externo (WhatsApp)</p>
                </div>
              </div>
            ) : demanda.solicitante ? (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400 font-bold text-sm">
                  {demanda.solicitante.nome.charAt(0)}
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-200">{demanda.solicitante.nome}</p>
                  <p className="text-xs text-zinc-500">{demanda.solicitante.email}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-zinc-500">Não identificado</p>
            )}
            {/* Telefone de quem solicitou via WhatsApp */}
            {demanda.telefoneSolicitante && (
              <div className="mt-3 pt-3 border-t border-zinc-800">
                <QuickWhatsapp
                  telefone={demanda.telefoneSolicitante}
                  nome={demanda.nomeSolicitante ?? demanda.solicitante?.nome ?? "Solicitante"}
                  label="WhatsApp do solicitante"
                />
              </div>
            )}
          </div>}

          {/* Datas — na gravação externa, o "Quando" da ficha já diz. */}
          {!ehCobertura && <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-4">
            <div className={surface.sectionHead}><h2 className={surface.sectionTitle}><Calendar aria-hidden /> Datas</h2></div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Criado</span>
                <span className="font-medium text-zinc-200">
                  {format(new Date(demanda.createdAt), "dd/MM/yyyy", { locale: ptBR })}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Prazo</span>
                <InlineEdit
                  value={demanda.dataLimite ? demanda.dataLimite.split("T")[0] : ""}
                  canEdit={podeEditar}
                  tipo="date"
                  placeholder="—"
                  onSave={(v) => salvarCampo({ dataLimite: v || null })}
                  display={demanda.dataLimite
                    ? <span className={cn("font-medium", prazoVencido(demanda.dataLimite) ? "text-red-400" : "text-zinc-200")}>{formatarData(demanda.dataLimite)}</span>
                    : <span className="text-zinc-600 text-xs">—</span>}
                />
              </div>
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 flex items-center gap-1"><Clapperboard className="w-3.5 h-3.5" /> {copy.dateCaptureLabel}</span>
                <InlineEdit
                  value={diaDoCampo(demanda.dataCaptacao)}
                  canEdit={podeEditar}
                  tipo="date"
                  placeholder="—"
                  onSave={async (v) => {
                    const novo = diaComHorarioMantido(demanda.dataCaptacao, v)
                    if (novo !== undefined) await salvarCampo({ dataCaptacao: novo })
                  }}
                  display={demanda.dataCaptacao
                    ? <span className="font-medium text-zinc-200">{formatarData(demanda.dataCaptacao)}</span>
                    : <span className="text-zinc-600 text-xs">—</span>}
                />
              </div>
            </div>
          </div>}

          </div>
          <div hidden={detailTab !== "aprovacao"} className={surface.tabSection}>
          {envioWhatsapp === "aprovacao" && (
            <EnviarParaWhatsapp aberto onFechar={() => setEnvioWhatsapp(null)} demandaId={demanda.id} link="aprovacao"
              telefoneDoCard={demanda.telefoneSolicitante || demanda.solicitante?.telefone}
              nomeDoCard={demanda.nomeSolicitante || demanda.solicitante?.nome} onEnviado={() => mutate()} />
          )}
          {/* Cobrança diária a quem pediu (25/11/2026): aprovar ou marcar como
              postado. Some sozinha fora dessas etapas. */}
          {!souExecutorExterno && (podeEditar || souResponsavel) && (
            <CobrancaQuemPediu demanda={demanda} ligada={!!dataMe?.modulos?.cobranca} onAtualizar={() => mutate()} />
          )}
          {/* Link do cliente — para quem é de fora do NuFlow. A aprovação em si
              (prévia, Aprovar, Pedir ajuste) está embutida ao lado, na coluna
              principal; aqui fica só o caminho para mandar ao cliente. */}
          {demanda.linkCliente && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-zinc-800 px-4 py-3">
            <span className={surface.hint}>Cliente de fora do NuFlow?</span>
            <button
              type="button"
              onClick={() => { navigator.clipboard.writeText(demanda.linkCliente); setCopiado(true); toast.success("Link do cliente copiado!"); setTimeout(() => setCopiado(false), 2000) }}
              className={surface.btn}
            >
              {copiado ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />} {copiado ? "Copiado" : "Copiar link para o cliente"}
            </button>
            {(podeEditar || souResponsavel) && (
              <button type="button" onClick={() => setEnvioWhatsapp("aprovacao")} className={surface.btn}>
                <MessageCircle className="w-4 h-4" aria-hidden /> Enviar para um WhatsApp
              </button>
            )}
            <Link href={demanda.linkCliente} target="_blank" className={surface.linkBtn}>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden /> Ver como o cliente vê
            </Link>
            <div className="basis-full empty:hidden">
              <AvisoLinkExpirado
                linkCliente={demanda.linkCliente}
                expiresAt={demanda.aprovacoesVideo?.[0]?.expiresAt}
                onRenovado={() => mutate()}
              />
            </div>
          </div>
          )}

          {/* Postagem: depois de aprovado, o link e o "Marcar como postado" ficam
              aqui. Quem executa por espelhamento não publica (a dona responde ao
              cliente final), e o servidor recusaria. */}
          {!demanda.postagemTipo && ["aprovado", "postagem_pendente"].includes(demanda.statusInterno) && !souExecutorExterno && (
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-4">
              <div className={surface.sectionHead}><h2 className={surface.sectionTitle}><Send aria-hidden /> Postagem</h2></div>
              <MarcarPostado demandaId={demanda.id} onFeito={() => mutate()} />
            </div>
          )}
          {demanda.postagemTipo && (
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800 p-4">
              <div className={surface.sectionHead}><h2 className={surface.sectionTitle}><Send aria-hidden /> Postagem</h2></div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-400">Plataforma:</span>
                  <span className="text-xs bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 px-2 py-0.5 rounded font-medium capitalize">
                    {demanda.postagemTipo}
                  </span>
                </div>
                {demanda.dataPostagem && (
                  <p className="text-xs text-zinc-500">
                    Postado em {format(new Date(demanda.dataPostagem), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                  </p>
                )}
                {demanda.linkPostagem && (
                  <a href={demanda.linkPostagem} target="_blank" rel="noreferrer"
                    className={surface.linkBtn}>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden /> Ver postagem
                  </a>
                )}
              </div>
            </div>
          )}

          </div>
          <div hidden={!ehCobertura && detailTab !== "conversa"} className={surface.tabSection}>
          <Recolhivel ativo={ehCobertura} titulo="Histórico">
          {/* Histórico */}
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800">
            <div className="px-4 py-3 border-b border-zinc-800">
              <h2 className={surface.sectionTitle}><Clock aria-hidden /> Histórico</h2>
            </div>
            <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
              {demanda.historicos?.map((h: { id: string; statusNovo: string; createdAt: string; origem: string; observacao?: string | null; usuario?: { nome: string } }) => {
                // Edição e troca de responsável não são status: entram no mesmo
                // histórico com um marcador próprio, e o que descreve o evento é a
                // observação ("Editou título e prazo"), não o rótulo de coluna.
                // O envio pelo WhatsApp e o convite (11/11/2026) seguem a mesma regra.
                const ehEvento = eventoDescritoPelaObservacao(h.statusNovo)
                return (
                <div key={h.id} className="flex items-start gap-2">
                  <div className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0",
                    ehEvento ? "bg-zinc-500" : "bg-purple-400")} />
                  <div>
                    <p className="text-xs font-medium text-zinc-300">
                      {/* Num Job o histórico se lê como sequência de FATOS
                          ("Videomaker aceitou"), não de estados ("Videomaker
                          Aceitou"). São leituras diferentes: um badge diz onde
                          o job está, uma linha de histórico diz o que houve.
                          Só a cobertura usa esse vocabulário — STATUS_LABELS
                          segue mandando no resto, intocado. */}
                      {ehCobertura
                        ? rotuloDeEvento(h.statusNovo, h.observacao)
                        : ehEvento ? (h.observacao ?? (h.statusNovo === EVENTO_EDICAO ? "Editou a demanda" : rotuloDeEvento(h.statusNovo, null))) : statusLabel(h.statusNovo, isGrowth)}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {format(new Date(h.createdAt), "dd/MM HH:mm", { locale: ptBR })}
                      {h.usuario ? ` · ${h.usuario.nome}` : ` · ${h.origem}`}
                    </p>
                  </div>
                </div>
                )
              })}
            </div>
          </div>
          </Recolhivel>
          </div>
        </div>
      </main>

      {/* Modal gerar link de aprovação (upload ou URL) */}
      {showLinkModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className={surface.dialog} role="dialog" aria-modal="true" aria-label={linkModalTipo === "brutos" ? copy.rawUploadModalTitle : copy.uploadModalTitle}>
            <h3>
              {linkModalTipo === "brutos" ? copy.rawUploadModalTitle : copy.uploadModalTitle}
            </h3>
            <p className={surface.hint}>
              {linkModalTipo === "brutos"
                ? copy.rawUploadModalDescription
                : copy.uploadModalDescription}
            </p>

            {/* Abas */}
            <div className={surface.segmented}>
              <button type="button" aria-pressed={linkModalTab === "upload"} onClick={() => setLinkModalTab("upload")}>
                Enviar arquivo
              </button>
              <button type="button" aria-pressed={linkModalTab === "url"} onClick={() => setLinkModalTab("url")}>
                Colar link
              </button>
            </div>

            {linkGerado ? (
              /* Link gerado com sucesso */
              <div className="space-y-3">
                <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3">
                  <p className="text-xs text-green-300 font-medium mb-1 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Link gerado. O solicitante recebeu pelo WhatsApp.</p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-green-300 truncate flex-1">{linkGerado}</span>
                    <button onClick={() => { navigator.clipboard.writeText(linkGerado); setCopiado(true); setTimeout(() => setCopiado(false), 2000) }}>
                      {copiado ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-zinc-500" />}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowLinkModal(false); setLinkGerado(""); setUrlVideoInput(""); setLinkModalFile(null); setLinkModalTipo("final") }}
                  className={cn(surface.btn, surface.btnWide)}
                >
                  Fechar
                </button>
              </div>
            ) : linkModalTab === "upload" ? (
              /* Aba Upload */
              <div className="space-y-3">
                <input
                  ref={fileRefLinkModal}
                  type="file"
                  accept={copy.fileAccept}
                  className="hidden"
                  onChange={e => setLinkModalFile(e.target.files?.[0] ?? null)}
                />
                {linkModalFile ? (
                  <div className={surface.fileRow}>
                    <span className={surface.fileBadge}>{isGrowth ? <FileText className="w-4 h-4" aria-hidden /> : <Film className="w-4 h-4" aria-hidden />}</span>
                    <span className={surface.fileName}><span>{linkModalFile.name}</span></span>
                    <button type="button" onClick={() => setLinkModalFile(null)} className={surface.iconBtn} data-perigo aria-label="Tirar arquivo">
                      <X aria-hidden />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRefLinkModal.current?.click()}
                    className={surface.dropzone}
                  >
                    <Upload className="w-5 h-5" aria-hidden />
                    <span>Escolher arquivo</span>
                    <span className={surface.hint}>
                      {linkModalTipo === "final" || isGrowth ? copy.uploadFormat : "mp4, mov, avi, webm · máx 49 MB"}
                    </span>
                  </button>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={gerarLinkAprovacao}
                    disabled={gerandoLink || !linkModalFile}
                    className={cn(surface.btnPrimary, "flex-1")}
                  >
                    {gerandoLink
                      ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando…</>
                      : linkModalTipo === "brutos"
                        ? <><Upload className="w-3.5 h-3.5" /> {isGrowth ? "Enviar Materiais" : "Enviar Brutos"}</>
                        : <><Send className="w-3.5 h-3.5" /> {isGrowth ? "Enviar Criativo" : "Enviar para Aprovação"}</>
                    }
                  </button>
                  <button type="button" onClick={() => { setShowLinkModal(false); setLinkModalFile(null); setLinkModalTipo("final") }} className={surface.btn}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              /* Aba URL */
              <div className="space-y-3">
                <input
                  className={surface.input}
                  aria-label="Link"
                  placeholder={isGrowth ? "Cole o link do arquivo" : "Cole o link do vídeo (YouTube, Vimeo ou outro)"}
                  value={urlVideoInput}
                  onChange={e => setUrlVideoInput(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={gerarLinkAprovacao}
                    disabled={gerandoLink || !urlVideoInput.trim()}
                    className={cn(surface.btnPrimary, "flex-1")}
                  >
                    {gerandoLink
                      ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando…</>
                      : linkModalTipo === "brutos"
                        ? <><Upload className="w-3.5 h-3.5" /> {isGrowth ? "Salvar URL dos materiais" : "Salvar URL Brutos"}</>
                        : <><Link2 className="w-3.5 h-3.5" /> Gerar link</>
                    }
                  </button>
                  <button type="button" onClick={() => { setShowLinkModal(false); setUrlVideoInput("") }} className={surface.btn}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Player de vídeo ─────────────────────────────────────────────── */}
      {/* O vídeo ampliado no próprio sistema (components/video/LightboxDeVideo):
          fecha no X, no Esc e no clique fora, e o card fica onde estava. */}
      {playerUrl && (() => {
        const arq = (demanda.arquivos as ArquivoVideo[] | undefined)?.find((a) => a.url === playerUrl || a.originalUrl === playerUrl)
        return (
          <LightboxDeVideo
            videos={[{
              url: playerUrl,
              nome: arq ? nomeDoVideo({ url: arq.url, nomeArquivo: nomeParaMostrar(arq.nomeArquivo, 1) }) : nomeDoVideo({ url: playerUrl }),
              download: provedorDoVideo(playerUrl) === "nuflow" ? paraDownload(arq?.originalUrl ?? playerUrl) : null,
            }]}
            onFechar={() => setPlayerUrl(null)}
          />
        )
      })()}
    </>
  )

  if (mode === "modal") {
    // Só fecha em clique direto no fundo. Antes qualquer clique que chegasse aqui
    // por bubbling fechava o modal — inclusive na margem em volta do card e na
    // barra de rolagem —, e quem estava editando um campo perdia o contexto no meio.
    return (
      <div
        className={cn("fixed inset-0 z-[60] bg-black/70 overflow-y-auto", surface.overlay)}
        onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}
      >
        <div
          className={cn("min-h-full w-full flex items-start justify-center p-4", surface.detailWrap, presentation === "drawer" && surface.drawerWrap)}
          onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}
        >
          <div className={cn("w-full max-w-6xl my-4 bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden", surface.surface, presentation === "drawer" && surface.drawer)} role="dialog" aria-modal="true" aria-label="Detalhes da demanda" onClick={(e) => e.stopPropagation()}>
            <div className={cn("sticky top-0 z-10 flex items-center justify-between gap-3 px-6 py-3.5 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur", surface.detailToolbar)}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-sm text-zinc-300">{demanda.codigo}</span>
                <StatusBadge status={demanda.statusInterno} isGrowth={isGrowth} />
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPresentation(presentation === "drawer" ? "modal" : "drawer")} className="flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800" title={presentation === "drawer" ? "Ver em tela grande" : "Voltar ao painel lateral"}>{presentation === "drawer" ? <><Maximize2 className="w-3.5 h-3.5" aria-hidden /> Ampliar</> : <><Minimize2 className="w-3.5 h-3.5" aria-hidden /> Reduzir</>}</button>
                {acoes}
                <button onClick={() => onClose?.()} className="p-1.5 text-zinc-500 hover:text-white rounded-lg hover:bg-zinc-800" aria-label="Fechar">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {corpo}
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <Header title={demanda.codigo} actions={<div className={surface.pageActions}>{acoes}</div>} />
      {corpo}
    </>
  )
}

// ── Sub-componentes utilitários ───────────────────────────────────────────────
function StatusBadge({ status, isGrowth = false }: { status: string; isGrowth?: boolean }) {
  const isUrgente = status.includes("urgencia")
  const isConcluido = ["aprovado", "postado", "entregue_cliente"].includes(status)
  const isAtencao = ["impedimento", "reprovado_cliente", "videomaker_recusou"].includes(status)
  return (
    <span className={cn(
      "text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap",
      isUrgente && "bg-red-500/15 text-red-400",
      isConcluido && "bg-green-500/15 text-green-400",
      isAtencao && "bg-orange-500/15 text-orange-400",
      !isUrgente && !isConcluido && !isAtencao && "bg-zinc-800 text-zinc-400"
    )}>
      {statusLabel(status, isGrowth)}
    </span>
  )
}

function LinkField({ label, value, editMode, onChange }: {
  label: string; value: string; editMode: boolean; onChange: (v: string) => void
}) {
  return (
    <div>
      <p className={surface.subTitle}>{label}</p>
      {editMode ? (
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="Cole o link"
          aria-label={label}
          className={surface.input}
        />
      ) : value ? (
        <a href={value} target="_blank" rel="noopener noreferrer" className={cn(surface.linkBtn, "max-w-full")}>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="truncate">{value}</span>
        </a>
      ) : (
        <span className={surface.empty}>Nenhum link ainda.</span>
      )}
    </div>
  )
}

/**
 * Na gravação externa o card não tem abas: o que não é do dia a dia (a
 * descrição antiga, arquivos, conversa, histórico) fica recolhido no fim, à
 * mão para consulta. Fora dela, não muda nada.
 */
function Recolhivel({ ativo, titulo, aberto = false, children }: { ativo: boolean; titulo: string; aberto?: boolean; children: ReactNode }) {
  if (!ativo) return <>{children}</>
  // `aberto`: já vem aberto (a descrição do pedido, Giovani 05/11/2026); fecha no clique.
  return (
    <details className={surface.recolhivel} open={aberto || undefined}>
      <summary>{titulo}</summary>
      <div className={surface.recolhivelCorpo}>{children}</div>
    </details>
  )
}
