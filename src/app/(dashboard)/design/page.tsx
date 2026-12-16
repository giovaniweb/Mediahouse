"use client"

import { useState, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import useSWR from "swr"
import { useSession } from "next-auth/react"
import { Plus } from "lucide-react"
import { FiltrosQuadro, lerPeriodo } from "@/components/kanban/FiltrosQuadro"
import { KanbanBoard } from "@/components/kanban/KanbanBoard"
import { GROWTH_COLUNAS, GROWTH_COLUNA_PARA_STATUS, growthColunaDe, type GrowthColunaId } from "@/lib/growth-kanban"
import { useTiposGrowth } from "@/components/demandas/SeletorTipoGrowth"
import { toast } from "sonner"
import { BarraVisao } from "@/components/demandas/BarraVisao"
import actionStyles from "@/components/demandas/DemandAction.module.css"
import { NovaDemandaPorDepartamento } from "@/components/demandas/NovaDemandaPorDepartamento"
import { DemandaModal } from "@/components/demandas/DemandaModal"
import type { AbaRapida } from "@/components/demandas/tipos-visao"
import { fetcher } from "@/lib/fetcher"
import { Header } from "@/components/layout/Header"
import { erroDaResposta, mensagemDeErro } from "@/lib/erro-cliente"

// Growth (gestão de conteúdos). Reutiliza a Demanda (area="design" internamente),
// mas com kanban próprio de 8 colunas e SEM qualquer dependência de Eventos.
// useSearchParams pede um limite de Suspense para o build pré-renderizar a rota.
export default function GrowthKanbanPage() {
  return <Suspense fallback={null}><GrowthKanban /></Suspense>
}

function GrowthKanban() {
  const { data: session } = useSession()
  // O card "Atrasadas" do dashboard do Growth chega com ?atrasadas=1 e abre já
  // no recorte, como no Audiovisual.
  const searchParams = useSearchParams()
  const router = useRouter()
  const atrasadasUrl = searchParams.get("atrasadas") === "1"
  // `?nova=1` abre o formulário (o "Novo pedido" da tela inicial de quem é do
  // Growth). Fechar tira o parâmetro, para o F5 não reabrir.
  const abrirNova = searchParams.get("nova") === "1"
  const [showNovaEstado, setShowNova] = useState(false)
  const showNova = showNovaEstado || abrirNova
  const fecharNova = () => { setShowNova(false); if (abrirNova) router.replace("/design", { scroll: false }) }

  // Filtros — adaptados às peculiaridades do Growth (pessoas/responsável,
  // linha/projeto, tipo de conteúdo, produto) em vez de videomaker/editor.
  const [search, setSearch] = useState("")
  const [filtroResp, setFiltroResp] = useState("")
  const [filtroPrazo, setFiltroPrazo] = useState("")
  const [filtroLinha, setFiltroLinha] = useState("")
  const [filtroTipo, setFiltroTipo] = useState("")
  const [filtroProduto, setFiltroProduto] = useState("")

  // Só o kanban, como no audiovisual (a Lista saiu de todo o sistema em 29/10/2026).
  const [selectedDetail, setSelectedDetail] = useState<string | null>(null)
  const [aba, setAba] = useState<AbaRapida>(atrasadasUrl ? "atrasadas" : "todos")

  // Dados que alimentam os selects dos filtros
  const { data: rData } = useSWR<{ responsaveis: Responsavel[] }>("/api/growth/responsaveis", fetcher)
  const responsaveis = rData?.responsaveis ?? []
  const { data: lData } = useSWR<{ linhas: { id: string; nome: string }[] }>("/api/growth/linhas-projetos", fetcher)
  const linhas = lData?.linhas ?? []
  const { data: pData } = useSWR<{ produtos: { id: string; nome: string }[] }>("/api/produtos?limit=200", fetcher)
  // O filtro procura em todo tipo que a empresa já usou — escondido ou
  // excluído também: card antigo continua sendo filtrável.
  const { rotulos: rotulosTipos } = useTiposGrowth()
  const opcoesTipo = Object.entries(rotulosTipos)
    .map(([valor, rotulo]) => ({ valor, rotulo }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"))
  const produtos = pData?.produtos ?? []

  const [navegacaoFila,setNavegacaoFila] = useState({filtro:"",pagina:1})
  const params = new URLSearchParams()
  params.set("filaTrabalho","1")
  params.set("area", "design")
  if (search) params.set("search", search)
  if (aba === "minhas") params.set("mine", "1")
  if (aba === "criadas") params.set("criadasPorMim", "1")
  if (aba === "atrasadas") params.set("atrasadas", "1")
  if (filtroResp) params.set("responsavelId", filtroResp)
  const prazo = lerPeriodo(filtroPrazo)
  if (prazo.de) params.set("prazoDe", prazo.de)
  if (prazo.ate) params.set("prazoAte", prazo.ate)
  if (filtroLinha) params.set("linhaProjetoId", filtroLinha)
  if (filtroTipo) params.set("tipoVideo", filtroTipo)
  if (filtroProduto) params.set("produtoId", filtroProduto)

  const chaveFiltro = params.toString()
  const paginaFila = navegacaoFila.filtro === chaveFiltro ? navegacaoFila.pagina : 1
  const mudarPagina = (pagina:number) => setNavegacaoFila({filtro:chaveFiltro,pagina})
  params.set("limit","100"); params.set("offset",String((paginaFila-1)*100))
  const { data, mutate } = useSWR(`/api/demandas?${params}`, fetcher, { refreshInterval: 30000 })

  // Tamanho da fila sem recorte nem filtro, para o topo dizer "18 de 240 na
  // fila" em vez de chamar o recorte de fila. Uma linha só: interessa o total.
  const recortado = chaveFiltro !== "filaTrabalho=1&area=design"
  const { data: dataFila } = useSWR<{ total: number }>(recortado ? "/api/demandas?filaTrabalho=1&area=design&limit=1" : null, fetcher, { refreshInterval: 30000 })
  const demandasAll = data?.demandas ?? []

  const demandas = demandasAll

  const handleMove = useCallback(async (demandaId: string, novaColuna: string, extra?: { observacao: string }) => {
    const statusInterno = GROWTH_COLUNA_PARA_STATUS[novaColuna as GrowthColunaId]
    if (!statusInterno) return
    const anterior = data?.demandas?.find((d: { id: string }) => d.id === demandaId)?.statusInterno
    const atualizar = (status: string) => mutate((prev: { demandas: Array<{ id: string; statusInterno: string }> } | undefined) => prev ? ({
      ...prev,
      demandas: prev.demandas.map(d => d.id === demandaId ? { ...d, statusInterno: status } : d),
    }) : prev, false)
    await atualizar(statusInterno)
    try {
      const res = await fetch(`/api/demandas/${demandaId}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusInterno, origem: "kanban", ...extra }),
      })
      if (!res.ok) {
        if (anterior) await atualizar(anterior)
        toast.error(mensagemDeErro(await erroDaResposta(res), "Não foi possível mover o card."))
      }
      void mutate()
    } catch {
      if (anterior) await atualizar(anterior)
      void mutate()
      toast.error("Erro de conexão. Não foi possível confirmar o movimento do card.")
    }
  }, [mutate, data])

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm("Excluir esta demanda?")) return
    await fetch(`/api/demandas/${id}`, { method: "DELETE" }); mutate()
  }, [mutate])

  const handleDuplicate = useCallback(async (id: string) => {
    await fetch(`/api/demandas/${id}/duplicate`, { method: "POST" }); mutate()
  }, [mutate])

  return (
    <div className="flex flex-col h-full">
      <Header title="Growth · Demandas" actions={<button onClick={() => setShowNova(true)} className={actionStyles.newDemand}><Plus className="w-4 h-4" /> Nova Demanda</button>} />

      <div className="px-4 pt-1 pb-3">
        <BarraVisao
          aviso={demandas.some((d: {statusVisivel: string; finalizadaEm?: string | null}) => d.statusVisivel === "finalizado" && !d.finalizadaEm) ? "Há concluídos antigos sem data nesta página. Eles continuam visíveis até a revisão; nenhuma data foi inventada." : undefined}
          area="growth"
          filters={(
            <FiltrosQuadro
              busca={search}
              onBusca={setSearch}
              placeholder="Buscar demanda…"
              filtros={[
                { id: "prazo", rotulo: "Prazo", tipo: "periodo", valor: filtroPrazo, onChange: setFiltroPrazo },
                // No Growth quem pega o card é sempre alguém da casa (responsável),
                // então "Pessoa" é a lista de responsáveis, sem prefixo de papel.
                { id: "pessoa", rotulo: "Pessoa", valor: filtroResp, onChange: setFiltroResp, opcoes: responsaveis.map(r => ({ valor: r.id, rotulo: r.label ?? r.nome })) },
                { id: "linha", rotulo: "Linha de produto", valor: filtroLinha, onChange: setFiltroLinha, opcoes: linhas.map(l => ({ valor: l.id, rotulo: l.nome })) },
                { id: "tipo", rotulo: "Tipo de conteúdo", valor: filtroTipo, onChange: setFiltroTipo, opcoes: opcoesTipo },
                { id: "produto", rotulo: "Produto", valor: filtroProduto, onChange: setFiltroProduto, opcoes: produtos.map(p => ({ valor: p.id, rotulo: p.nome })) },
              ]}
            />
          )}
          demandas={demandas}
          aba={aba}
          onAba={setAba}
          total={data?.total}
          totalFila={recortado ? dataFila?.total : data?.total}
          pagina={paginaFila}
          onPagina={mudarPagina}
        />
      </div>

      <DemandaModal demandaId={selectedDetail} onClose={() => setSelectedDetail(null)} />
      <div data-kanban-container className="flex-1 min-h-[560px] px-4 pb-4 pt-2 overflow-hidden">
        <KanbanBoard
          demandas={demandas}
          onMove={handleMove}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          papel={session?.user?.papel}
          colunas={GROWTH_COLUNAS}
          getColuna={(d) => growthColunaDe(d.statusInterno)}
          colunaParaStatus={GROWTH_COLUNA_PARA_STATUS}
          openMode="modal"
          historico="/historico/growth"
          onNovo={() => setShowNova(true)}
        />
      </div>

      {/* Abre no Growth; "Vai para" troca para o Audiovisual. */}
      <NovaDemandaPorDepartamento
        open={showNova}
        inicial="growth"
        onClose={fecharNova}
        onCreatedGrowth={() => mutate()}
      />
    </div>
  )
}

type Responsavel = { id: string; nome: string; email: string | null; tipo: string; label: string }
