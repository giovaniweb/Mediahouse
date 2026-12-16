"use client"

// Nova Demanda do Growth (area="design").
//
// Herda o chassi do modal do audiovisual — mesma casca, mesmo rascunho, mesmo
// rodapé de arquivos — porque a proteção contra perder o que foi escrito não é
// um recurso do audiovisual, é do formulário. O que muda é o miolo: o bloco do
// meio se monta a partir do catálogo de tipos do Growth.

import { useEffect, useState } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import {
  Plus, Calendar, Loader2, LayoutGrid, ClipboardList, Settings2, Users, Sparkles,
  Square, RectangleVertical, Smartphone,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { fetcher } from "@/lib/fetcher"
import { hojeEmSaoPaulo } from "@/lib/datas"
import { ErroApi, erroDeCorpo, mensagemDeErro } from "@/lib/erro-cliente"
import { enviarAnexos } from "@/lib/upload-documento"
import { useRascunho } from "@/lib/use-rascunho"
import { tituloDaIdeia, useIdeiaSocial, useMudouDesdeAbrir, valoresDaIdeia, type OrigemSocial } from "@/components/social/ideiaNoFormulario"
import { AnexosDaIdeia } from "@/components/social/AnexosDaIdeia"
import { tipoConteudoProprio } from "@/lib/growth-tipos"
import { SeletorTipoGrowth, useTiposGrowth } from "./SeletorTipoGrowth"
import {
  tipoConteudoDe, campoVisivel, campoDescricaoDe, CHAVE_DESCRICAO,
  type CampoCondicional, type IconeVisual,
} from "@/lib/growth-conteudo"
import {
  Secao, Campo, Seta, Chip, DivisorBloco,
  inputClass, selectClass, erroClass, MOTIVOS_URGENCIA, COR_PRIORIDADE,
} from "./campos-formulario"
import { ModalFormulario } from "./ModalFormulario"
import { BannerRascunho } from "./BannerRascunho"
import { SecaoArquivos, juntarReferencias } from "./SecaoArquivos"
import { camposDoFoco, erroDoFoco, focoDe, type Foco } from "@/lib/foco-demanda"
import { SecaoFoco, useMarcas } from "./SecaoFoco"
import { TrocaDepartamento, type DepartamentoDoPedido } from "./TrocaDepartamento"

interface Responsavel { id: string; nome: string; email: string | null; tipo: string; label: string }
interface Item { id: string; nome: string }

interface RascunhoGrowth {
  titulo: string
  tipoVideo: string
  prioridade: string
  motivoUrgencia: string
  dataLimite: string
  classificacao: string
  linhaProjetoId: string
  responsavelIds: string[]
  produtoIds: string[]
  foco: Foco
  marcaId: string
  detalhes: Record<string, string>
  referencias: string[]
  novaReferencia: string
  linkBrutos: string
}

const PADRAO: RascunhoGrowth = {
  // tipoVideo SEM padrão de propósito: ele decide quais campos o formulário
  // pergunta E se a demanda é peça ou tarefa. Enquanto o padrão era "post",
  // quem não mexia no campo criava peça gráfica — foi assim que "CONFIGURAÇÃO
  // DE LEAD SCORING" e "AJUSTES DE CAMPOS PERSONALIZADOS NO CRM" viraram post.
  titulo: "", tipoVideo: "", prioridade: "normal", motivoUrgencia: "",
  dataLimite: "", classificacao: "", linhaProjetoId: "", responsavelIds: [], produtoIds: [], foco: "equipamento", marcaId: "",
  detalhes: {}, referencias: [], novaReferencia: "", linkBrutos: "",
}

export function NovaDemandaGrowthModal({ open, onClose, onCreated, social, trocarDepartamento }: {
  open: boolean
  onClose: () => void
  onCreated: () => void
  /** Aberto pelo quadro da social: o mesmo formulário salva ideia ou envia o pedido. */
  social?: OrigemSocial
  /** Troca para o formulário do Audiovisual. Sem ele, o topo só diz para onde vai. */
  trocarDepartamento?: (para: DepartamentoDoPedido) => void
}) {
  const [titulo, setTitulo] = useState(PADRAO.titulo)
  const [tipoVideo, setTipoVideo] = useState(PADRAO.tipoVideo)
  const [prioridade, setPrioridade] = useState(PADRAO.prioridade)
  const [motivoUrgencia, setMotivoUrgencia] = useState(PADRAO.motivoUrgencia)
  const [dataLimite, setDataLimite] = useState(PADRAO.dataLimite)
  const [classificacao, setClassificacao] = useState(PADRAO.classificacao)
  const [linhaProjetoId, setLinhaProjetoId] = useState(PADRAO.linhaProjetoId)
  const [responsavelIds, setResponsavelIds] = useState<string[]>(PADRAO.responsavelIds)
  const [produtoIds, setProdutoIds] = useState<string[]>(PADRAO.produtoIds)
  const [foco, setFoco] = useState<Foco>(PADRAO.foco)
  const [marcaId, setMarcaId] = useState(PADRAO.marcaId)
  const [detalhes, setDetalhes] = useState<Record<string, string>>(PADRAO.detalhes)
  const [referencias, setReferencias] = useState<string[]>(PADRAO.referencias)
  const [novaReferencia, setNovaReferencia] = useState(PADRAO.novaReferencia)
  const [linkBrutos, setLinkBrutos] = useState(PADRAO.linkBrutos)

  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  // Anexos ficam na memória até a demanda existir: o upload é por demandaId.
  const [anexos, setAnexos] = useState<File[]>([])
  const [enviandoAnexos, setEnviandoAnexos] = useState(false)

  const { data: rData } = useSWR<{ responsaveis: Responsavel[] }>(open ? "/api/growth/responsaveis" : null, fetcher)
  const responsaveis = rData?.responsaveis ?? []
  const { data: lData } = useSWR<{ linhas: Item[] }>(open ? "/api/growth/linhas-projetos" : null, fetcher)
  const linhas = lData?.linhas ?? []
  const { data: pData } = useSWR<{ produtos: Item[] }>(open ? "/api/produtos?limit=100" : null, fetcher)
  const produtos = pData?.produtos ?? []
  const marcas = useMarcas(open)

  // A lista do campo Tipo é da empresa: catálogo fixo menos o que ela escondeu,
  // mais os tipos que ela criou (lib/growth-tipos.ts). Tipo próprio pergunta só
  // a descrição padrão; o rodapé de arquivos é o mesmo de todos.
  const tiposGrowth = useTiposGrowth(open)
  const tipo = tipoConteudoDe(tipoVideo)
    ?? (tipoVideo && tiposGrowth.rotulos[tipoVideo] ? tipoConteudoProprio(tipoVideo, tiposGrowth.rotulos[tipoVideo]) : undefined)
  // A descrição deixou de ser um "Observação / Objetivo" genérico no topo: cada
  // tipo pergunta o que precisa saber, no miolo. O valor continua indo para a
  // coluna Demanda.descricao — a pergunta muda, o destino não.
  const campoDescricao = campoDescricaoDe(tipo)
  const descricao = detalhes[CHAVE_DESCRICAO] ?? ""
  // Campo escondido não vale: trocar "Pronta" por "Precisa criar" não pode deixar
  // um "Texto da Copy" órfão viajando no payload nem no rascunho.
  const camposVisiveis = (tipo?.campos ?? []).filter((c) => campoVisivel(c, detalhes))

  const temConteudo = !!(
    titulo.trim() || dataLimite || classificacao || linhaProjetoId ||
    responsavelIds.length > 0 || produtoIds.length > 0 || !!marcaId || referencias.length > 0 ||
    novaReferencia.trim() || linkBrutos.trim() || anexos.length > 0 ||
    motivoUrgencia || Object.values(detalhes).some((v) => v.trim())
  )

  function restaurar(s: Partial<RascunhoGrowth>) {
    setTitulo(s.titulo ?? PADRAO.titulo)
    setTipoVideo(s.tipoVideo ?? PADRAO.tipoVideo)
    setPrioridade(s.prioridade ?? PADRAO.prioridade)
    setMotivoUrgencia(s.motivoUrgencia ?? PADRAO.motivoUrgencia)
    setDataLimite(s.dataLimite ?? PADRAO.dataLimite)
    setClassificacao(s.classificacao ?? PADRAO.classificacao)
    setLinhaProjetoId(s.linhaProjetoId ?? PADRAO.linhaProjetoId)
    setResponsavelIds(s.responsavelIds ?? [])
    setProdutoIds(s.produtoIds ?? [])
    setFoco(focoDe(s.foco))
    setMarcaId(s.marcaId ?? PADRAO.marcaId)
    setDetalhes(s.detalhes ?? {})
    setReferencias(s.referencias ?? [])
    setNovaReferencia(s.novaReferencia ?? PADRAO.novaReferencia)
    setLinkBrutos(s.linkBrutos ?? PADRAO.linkBrutos)
    setAnexos([])
    setErrors({})
  }

  const { rascunhoRecuperado, limpar, descartar } = useRascunho<RascunhoGrowth>({
    chave: "nuflow:rascunho-nova-demanda-growth",
    aberto: open && !social,
    temConteudo,
    valores: {
      titulo, tipoVideo, prioridade, motivoUrgencia, dataLimite, classificacao,
      linhaProjetoId, responsavelIds, produtoIds, foco, marcaId, detalhes, referencias, novaReferencia, linkBrutos,
    },
    aoRestaurar: restaurar,
  })

  // Pelo quadro da social o rascunho é a própria ideia (ver NovaDemandaModal).
  // A linha é a da ideia: a social pede para a linha dela.
  const ideia = useIdeiaSocial(social)
  const [ideiaCarregada, setIdeiaCarregada] = useState(false)
  useEffect(() => {
    if (!open || !social) return
    const v = valoresDaIdeia<RascunhoGrowth & { descricao?: string }>(social, "dataLimite")
    const detalhesIdeia = v.detalhes ?? {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega a ideia ao abrir, como o rascunho
    restaurar({
      ...v,
      // Post já pergunta descrição e formato: sem tipo escolhido, o formulário
      // da social não mostraria nenhum dos dois.
      tipoVideo: v.tipoVideo || "post",
      linhaProjetoId: social.linhaProjetoId,
      detalhes: detalhesIdeia[CHAVE_DESCRICAO] || !v.descricao ? detalhesIdeia : { ...detalhesIdeia, [CHAVE_DESCRICAO]: v.descricao },
    })
    setIdeiaCarregada(true)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const mudou = useMudouDesdeAbrir(ideiaCarregada, { anexosIdeia: ideia.anexosIdeia.length, titulo, tipoVideo, prioridade, dataLimite, classificacao, responsavelIds, produtoIds, foco, marcaId, detalhes, referencias, novaReferencia, anexos: anexos.length })

  function tentarFechar() {
    // O aviso não pode prometer os anexos: File não sobrevive ao localStorage.
    const avisoAnexos = anexos.length > 0
      ? ` Os ${anexos.length} arquivo(s) selecionado(s) precisarão ser anexados de novo.`
      : ""
    if (social) {
      if (!social.somenteLeitura && mudou && !confirm("Fechar sem salvar? O que você mudou agora se perde.")) return
      return onClose()
    }
    if (temConteudo && !confirm(`Fechar sem criar a demanda? O texto fica guardado e volta na próxima vez que abrir.${avisoAnexos}`)) {
      return
    }
    onClose()
  }

  // ── Quadro da social: a ideia ─────────────────────────────────────────────
  async function gravarIdeia(): Promise<string> {
    // Sem título, a ideia leva a 1ª linha da descrição — e o campo mostra isso.
    const tituloFinal = tituloDaIdeia(titulo, descricao)
    if (tituloFinal !== titulo) setTitulo(tituloFinal)
    const { id, falhas } = await ideia.gravar({
      titulo: tituloFinal,
      descricao: descricao.trim(),
      linkReferencia: referencias[0] ?? (novaReferencia.trim() || null),
      area: "design",
      dataPostagem: dataLimite || null,
      formulario: {
        titulo: tituloFinal, tipoVideo, prioridade, motivoUrgencia, dataLimite, classificacao,
        linhaProjetoId, responsavelIds, produtoIds, foco, marcaId, detalhes, referencias, novaReferencia, linkBrutos,
      },
    }, anexos)
    // Os arquivos novos sobem para a ideia; ao virar pedido, o servidor os
    // copia para a demanda (lib/social.ts, ligarIdeiaAoPedido).
    if (anexos.length > 0) setAnexos([])
    if (falhas.length > 0) toast.error(`Não foi possível guardar: ${falhas.join(", ")}`)
    return id
  }

  async function salvarComoIdeia() {
    if (tituloDaIdeia(titulo, descricao).length < 3) {
      setErrors({ titulo: "Escreva um título ou a descrição" })
      return toast.error("Escreva um título ou a descrição da ideia.")
    }
    setSaving(true)
    try {
      await gravarIdeia()
      toast.success(dataLimite ? "Ideia salva no plano." : "Ideia salva.")
      social!.aoTerminar({ tipo: "ideia" })
    } catch (e) {
      toast.error(mensagemDeErro(e, "Não foi possível salvar a ideia."))
    } finally {
      setSaving(false)
    }
  }

  function limparCampo(campo: string) {
    setErrors((prev) => (prev[campo] ? { ...prev, [campo]: "" } : prev))
  }

  function validate() {
    const errs: Record<string, string> = {}
    if (titulo.trim().length < 3) errs.titulo = "Mínimo 3 caracteres"
    // Sem padrão, o tipo precisa ser escolhido. É o campo que decide o resto do
    // formulário — herdar "post" no silêncio fazia tarefa de CRM nascer peça.
    if (!tipoVideo) errs.tipoVideo = "Escolha o tipo"
    // A coluna Demanda.descricao é NOT NULL e alimenta a triagem por IA: sem
    // este campo a demanda nem chega ao servidor.
    if (descricao.trim().length < 10) errs.descricao = "Mínimo 10 caracteres"
    if (prioridade === "urgente" && !motivoUrgencia) errs.motivoUrgencia = "Informe o motivo"
    // Pela social, a data da postagem é o prazo — e é o que põe o pedido no calendário dela.
    if (social && !dataLimite) errs.dataLimite = "Informe a data da postagem"
    // No Growth o equipamento nunca foi obrigatório; institucional pede a marca.
    const erroFoco = erroDoFoco(foco, marcaId, produtoIds, {
      temMarcas: marcas.length > 0, temProdutos: produtos.length > 0, equipamentoObrigatorio: false,
    })
    if (erroFoco) errs[erroFoco.campo] = erroFoco.mensagem
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSubmit() {
    if (!validate()) {
      toast.error("Faltam campos obrigatórios.")
      return
    }
    setSaving(true)
    try {
      // Pela social, a ideia é gravada antes: se o pedido falhar, nada se perde.
      const ideiaDoPedido = social ? await gravarIdeia() : undefined
      // detalhesEntrega é chaveado pelo label amigável (é assim que a tela de
      // detalhe exibe). Só entram os campos visíveis e preenchidos.
      const detalhesEntrega: Record<string, string> = {}
      for (const c of camposVisiveis) {
        // A descrição vai para a coluna própria, não para o Json de detalhes —
        // gravar nos dois lugares faria a tela de detalhe exibir o mesmo texto
        // duas vezes.
        if (c.mapeiaPara === "descricao") continue
        const v = detalhes[c.key]
        if (v !== undefined && v !== "") detalhesEntrega[c.label] = v
      }

      // O link digitado e ainda não confirmado no botão conta: perder o que a
      // pessoa acabou de colar por causa de um clique a menos é o tipo de
      // detalhe que faz o campo parecer quebrado.
      const referencia = juntarReferencias(referencias, novaReferencia)

      const body: Record<string, unknown> = {
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        area: "design",
        departamento: "growth",
        tipoVideo,
        // Growth não tem cidade física (o schema exige cidade >= 2 chars).
        cidade: "Remoto",
        prioridade,
        ...(motivoUrgencia && { motivoUrgencia }),
        ...(dataLimite && { dataLimite: new Date(dataLimite).toISOString() }),
        ...(classificacao && { classificacao }),
        ...(linhaProjetoId && { linhaProjetoId }),
        responsavelIds,
        ...camposDoFoco(foco, marcaId, produtoIds, marcas.length > 0),
        ...(Object.keys(detalhesEntrega).length ? { detalhesEntrega } : {}),
        ...(referencia && { referencia }),
        ...(linkBrutos.trim() ? { linkBrutos: linkBrutos.trim() } : {}),
        ...(ideiaDoPedido ? { ideiaId: ideiaDoPedido } : {}),
      }

      const res = await fetch("/api/demandas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })

      const text = await res.text()
      let json: Record<string, unknown> = {}
      try { json = JSON.parse(text) } catch { /* body não é JSON */ }

      if (!res.ok) throw erroDeCorpo(json, res.status, text, "Não foi possível criar a demanda.")

      toast.success(social ? `Pedido ${json.codigo ?? ""} enviado ao Growth.` : `Demanda ${json.codigo ?? ""} criada no Growth.`)
      if (!social) limpar()

      // Pela social, os arquivos já subiram para a ideia e o servidor os copiou.
      if (!social && anexos.length > 0 && typeof json.id === "string") {
        setEnviandoAnexos(true)
        const falhas = await enviarAnexos(json.id, anexos)
        setEnviandoAnexos(false)
        if (falhas.length > 0) toast.error(`Não foi possível anexar: ${falhas.join(", ")}`)
        else toast.success(`${anexos.length} anexo(s) enviado(s)`)
      }

      // Fica no kanban: quem abre demanda do Growth costuma abrir várias
      // seguidas, e ser jogado para a tela de detalhe quebra o ritmo.
      if (social) social.aoTerminar({ tipo: "pedido", codigo: typeof json.codigo === "string" ? json.codigo : undefined })
      else onCreated()
    } catch (e) {
      if (e instanceof ErroApi && e.temCampos()) setErrors(e.campos)
      toast.error(mensagemDeErro(e, "Não foi possível criar a demanda."))
    } finally {
      setSaving(false)
    }
  }

  const ocupado = saving || enviandoAnexos

  return (
    <ModalFormulario
      aberto={open}
      titulo={social ? `Arte · ${social.linhaNome}` : "Nova Demanda · Growth"}
      icone={Sparkles}
      aoTentarFechar={tentarFechar}
      aoConfirmar={handleSubmit}
      ocupado={ocupado}
      acaoSecundaria={social ? { rotulo: "Salvar como ideia", aoClicar: salvarComoIdeia } : undefined}
      semConfirmar={social?.somenteLeitura}
      rotuloConfirmar={
        enviandoAnexos
          ? <><Loader2 className="h-4 w-4 animate-spin" /> Enviando anexos...</>
          : saving
          ? <><Loader2 className="h-4 w-4 animate-spin" /> {social ? "Salvando..." : "Criando..."}</>
          : social
          ? <>Enviar para a equipe <span aria-hidden>→</span></>
          : <>Criar Demanda <span aria-hidden>→</span></>
      }
    >
      {social && !social.somenteLeitura && (
        <p className="mb-6 rounded-xl border border-purple-500/20 bg-purple-500/5 px-4 py-3 text-sm text-zinc-300">
          <b className="text-zinc-100">Salvar como ideia</b> guarda no seu quadro, sem mandar para ninguém.{" "}
          <b className="text-zinc-100">Enviar para a equipe</b> vira pedido na Entrada do Growth, com a data da postagem como prazo.
        </p>
      )}
      {!social && <TrocaDepartamento atual="growth" onTrocar={trocarDepartamento} />}
      {rascunhoRecuperado && <BannerRascunho aoDescartar={descartar} />}

      {/* ── Bloco 1: o pedido ───────────────────────────────────────────
          O título vem primeiro porque é o que a pessoa já sabe quando abre o
          formulário — categorizar vem depois de nomear. A ordem do CÓDIGO é
          também a ordem em que o grid empilha no celular, então o campo certo
          fica no topo nas duas larguras sem precisar de `order-*`. */}
      <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">

        <Secao icone={ClipboardList} titulo="O que precisa ser feito?">
          <Campo label="Título da demanda" obrigatorio erro={errors.titulo}>
            <input
              value={titulo}
              onChange={(e) => { setTitulo(e.target.value); limparCampo("titulo") }}
              placeholder="Ex.: Carrossel Mounjaro — 5 mitos"
              className={cn(inputClass, errors.titulo && erroClass)}
            />
          </Campo>
        </Secao>

        <Secao icone={LayoutGrid} titulo="Tipo de demanda">
          <Campo label="Tipo" obrigatorio erro={errors.tipoVideo}>
            <SeletorTipoGrowth
              valor={tipoVideo}
              erro={errors.tipoVideo}
              dados={tiposGrowth}
              recarregar={tiposGrowth.recarregar}
              onChange={(key) => {
                setTipoVideo(key)
                limparCampo("tipoVideo")
                // Os campos específicos mudam com o tipo, mas a descrição
                // sobrevive: quem escreveu o briefing e só então percebeu que
                // era carrossel e não post não deve perder o texto.
                setDetalhes((d): Record<string, string> =>
                  d[CHAVE_DESCRICAO] ? { [CHAVE_DESCRICAO]: d[CHAVE_DESCRICAO] } : {})
              }}
            />
          </Campo>

          <div className="grid grid-cols-2 gap-4">
            <Campo label="Prioridade" obrigatorio>
              <div className="relative">
                <span className={cn("pointer-events-none absolute left-3.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full", COR_PRIORIDADE[prioridade])} />
                <select
                  value={prioridade}
                  onChange={(e) => {
                    setPrioridade(e.target.value)
                    if (e.target.value !== "urgente") { setMotivoUrgencia(""); limparCampo("motivoUrgencia") }
                  }}
                  className={cn(selectClass, "pl-8")}
                >
                  <option value="normal">Normal</option>
                  <option value="alta">Alta</option>
                  <option value="urgente">Urgente</option>
                </select>
                <Seta />
              </div>
            </Campo>

            <Campo label={social ? "Data da postagem" : "Prazo de entrega"} opcional={!social} obrigatorio={!!social} erro={errors.dataLimite}>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="date"
                  min={hojeEmSaoPaulo()}
                  value={dataLimite}
                  onChange={(e) => { setDataLimite(e.target.value); limparCampo("dataLimite") }}
                  className={cn(inputClass, "pl-10", errors.dataLimite && erroClass)}
                />
              </div>
            </Campo>
          </div>

          {prioridade === "urgente" && (
            <Campo label="Motivo da urgência" obrigatorio erro={errors.motivoUrgencia}>
              <div className="relative">
                <select
                  value={motivoUrgencia}
                  onChange={(e) => { setMotivoUrgencia(e.target.value); limparCampo("motivoUrgencia") }}
                  className={cn(selectClass, errors.motivoUrgencia && erroClass)}
                >
                  <option value="">Selecionar motivo...</option>
                  {MOTIVOS_URGENCIA.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <Seta />
              </div>
            </Campo>
          )}
        </Secao>
      </div>

      {/* ── Bloco 2: o miolo dinâmico, por tipo de demanda ─────────────── */}
      {camposVisiveis.length > 0 && (
        <>
          <DivisorBloco />
          <Secao icone={Settings2} titulo={`Detalhes — ${tipo?.label}`}>
            <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
              {camposVisiveis.map((c) => (
                <div key={c.key} className={cn("min-w-0", c.largura === "inteira" && "md:col-span-2")}>
                  <CampoDinamico
                    campo={c}
                    valor={detalhes[c.key] ?? ""}
                    erro={c.mapeiaPara === "descricao" ? errors.descricao : undefined}
                    onChange={(v) => {
                      setDetalhes((d) => ({ ...d, [c.key]: v }))
                      if (c.mapeiaPara === "descricao") limparCampo("descricao")
                    }}
                  />
                </div>
              ))}
            </div>
          </Secao>
        </>
      )}

      <DivisorBloco />

      {/* ── Bloco 3: classificação/equipe + o rodapé fixo de arquivos ──── */}
      <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">

        <Secao icone={Users} titulo="Classificação e equipe">
          <Campo label="Classificação" opcional>
            <div className="flex gap-3">
              {(["b2c", "b2b"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setClassificacao((prev) => (prev === c ? "" : c))}
                  className={cn(
                    "flex-1 rounded-xl border py-2.5 text-xs font-bold uppercase transition-colors",
                    classificacao === c
                      ? c === "b2c"
                        ? "border-purple-500 bg-purple-600/20 text-purple-200"
                        : "border-blue-500 bg-blue-600/20 text-blue-200"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                  )}
                >
                  {c.toUpperCase()}
                </button>
              ))}
            </div>
          </Campo>

          <Campo label="Linha / Projeto" opcional={!social}>
            <div className="relative">
              <select
                value={linhaProjetoId}
                onChange={(e) => setLinhaProjetoId(e.target.value)}
                disabled={!!social}
                className={cn(selectClass, social && "opacity-70")}
              >
                <option value="">— Sem linha/projeto —</option>
                {linhas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
              <Seta />
            </div>
            {linhas.length === 0 && (
              <p className="mt-1 text-xs text-zinc-600">Nenhuma linha/projeto cadastrada. Cadastre em Configurações → Linhas / Projetos.</p>
            )}
          </Campo>

          <Campo label="Responsáveis" opcional>
            <div className="relative">
              <Plus className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <select
                value=""
                onChange={(e) => {
                  const id = e.target.value
                  if (id) setResponsavelIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
                }}
                className={cn(selectClass, "pl-10")}
              >
                <option value="">Adicionar responsável</option>
                {responsaveis.filter((r) => !responsavelIds.includes(r.id))
                  .map((r) => <option key={r.id} value={r.id}>{r.label ?? r.nome}</option>)}
              </select>
              <Seta />
            </div>
            {responsavelIds.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {responsavelIds.map((id) => {
                  const r = responsaveis.find((x) => x.id === id)
                  return (
                    <Chip
                      key={id}
                      texto={r?.label ?? r?.nome ?? id}
                      onRemover={() => setResponsavelIds((prev) => prev.filter((x) => x !== id))}
                    />
                  )
                })}
              </div>
            )}
            <p className="mt-1 text-xs text-zinc-600">Deixe em branco e a demanda entra na fila para alguém assumir.</p>
          </Campo>
        </Secao>

        <div className="space-y-8">
          <SecaoFoco
            foco={foco}
            onFoco={(f) => { setFoco(f); limparCampo("marcaId") }}
            marcaId={marcaId}
            onMarca={(id) => { setMarcaId(id); limparCampo("marcaId") }}
            marcas={marcas}
            erroMarca={errors.marcaId}
          >
            <div className="relative">
              <Plus className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <select
                value=""
                onChange={(e) => {
                  const id = e.target.value
                  if (id) setProdutoIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
                }}
                disabled={produtos.length === 0}
                className={cn(selectClass, "pl-10")}
              >
                <option value="">Adicionar equipamento / produto</option>
                {produtos.filter((p) => !produtoIds.includes(p.id))
                  .map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
              <Seta />
            </div>
            {produtoIds.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {produtoIds.map((id) => {
                  const p = produtos.find((x) => x.id === id)
                  return (
                    <Chip
                      key={id}
                      texto={p?.nome ?? id}
                      onRemover={() => setProdutoIds((prev) => prev.filter((x) => x !== id))}
                    />
                  )
                })}
              </div>
            )}
            {produtos.length === 0 && (
              <p className="text-xs text-zinc-600">Nenhum produto cadastrado. Cadastre em Produtos.</p>
            )}
          </SecaoFoco>

          {social && <AnexosDaIdeia anexos={ideia.anexosIdeia}
            onRemover={social.somenteLeitura ? undefined : (url) => ideia.setAnexosIdeia((l) => l.filter((a) => a.url !== url))} />}
          <SecaoArquivos
            anexos={anexos}
            onAnexos={setAnexos}
            referencias={referencias}
            onReferencias={setReferencias}
            novaReferencia={novaReferencia}
            onNovaReferencia={setNovaReferencia}
            linkBrutos={linkBrutos}
            onLinkBrutos={setLinkBrutos}
          />
        </div>
      </div>
    </ModalFormulario>
  )
}

const ICONES_VISUAIS: Record<IconeVisual, React.ComponentType<{ className?: string }>> = {
  quadrado: Square,
  retrato: RectangleVertical,
  celular: Smartphone,
}

/** Um campo do catálogo de tipos do Growth. */
function CampoDinamico({ campo, valor, erro, onChange }: {
  campo: CampoCondicional
  valor: string
  erro?: string
  onChange: (valor: string) => void
}) {
  // Cartões em vez de dropdown: o formato é uma escolha entre três, e três
  // opções escondidas atrás de um clique é atrito à toa. É o mesmo componente
  // do 9:16 / 16:9 do audiovisual.
  if (campo.tipo === "radio-visual") {
    return (
      <Campo label={campo.label} erro={erro}>
        <div className="flex gap-3">
          {(campo.opcoesVisuais ?? []).map(({ valor: v, rotulo, icone }) => {
            const Icone = ICONES_VISUAIS[icone]
            const ativo = valor === v
            return (
              <button
                key={v}
                type="button"
                // Clicar no ativo desmarca: o formato é opcional, e sem isso não
                // haveria como voltar atrás depois de escolher.
                onClick={() => onChange(ativo ? "" : v)}
                className={cn(
                  "flex flex-1 items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                  ativo
                    ? "border-purple-500 bg-purple-500/10"
                    : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                )}
              >
                <Icone className={cn("h-5 w-5 shrink-0", ativo ? "text-purple-300" : "text-zinc-500")} />
                <span className="min-w-0">
                  <span className={cn("block text-sm font-semibold", ativo ? "text-zinc-50" : "text-zinc-300")}>
                    {v}
                  </span>
                  <span className="block text-xs text-zinc-500">{rotulo}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Campo>
    )
  }

  if (campo.tipo === "select" || campo.tipo === "bool") {
    const opcoes = campo.tipo === "bool" ? ["Sim", "Não"] : (campo.opcoes ?? [])
    return (
      <Campo label={campo.label} erro={erro}>
        <div className="relative">
          <select value={valor} onChange={(e) => onChange(e.target.value)} className={selectClass}>
            <option value="">Selecionar...</option>
            {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <Seta />
        </div>
      </Campo>
    )
  }

  if (campo.tipo === "textarea") {
    return (
      <Campo label={campo.label} obrigatorio={campo.mapeiaPara === "descricao"} erro={erro}>
        <textarea
          rows={4}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          placeholder={campo.placeholder}
          className={cn(inputClass, "resize-y", erro && erroClass)}
        />
      </Campo>
    )
  }

  return (
    <Campo label={campo.label} erro={erro}>
      <input
        type={campo.tipo === "number" ? "number" : "text"}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={campo.placeholder}
        className={cn(inputClass, erro && erroClass)}
      />
    </Campo>
  )
}
