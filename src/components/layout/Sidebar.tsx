"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Film,
  Camera,
  Users,
  Bell,
  BarChart2,
  Settings,
  CalendarDays,
  CalendarRange,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  UserCog,
  Building2,
  Inbox,
  Home,
  Package,
  LogOut,
  Lightbulb,
  MessageSquare,
  MessageSquareWarning,
  FileText,
  Archive,
  PlayCircle,
  Clapperboard,
  PartyPopper,
  Truck,
  Boxes,
  Image as ImageIcon,
  Sparkles,
  Handshake,
  Layers,
  ScrollText,
  X,
  ChevronDown,
  Star,
  Flag,
  Library,
  ExternalLink,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { WhatsAppStatus } from "@/components/layout/WhatsAppStatus"
import { useMe } from "@/hooks/usePermissoes"
import { PERMISSAO_HREF_MAP } from "@/lib/permissoes"
import { rotaDeModuloDesligado } from "@/lib/modulos"
import { acessoDasAreas } from "@/lib/painel-departamento"
import { useNavegacaoMovel } from "@/components/layout/NavegacaoMovel"
import { signOut } from "next-auth/react"
import { VersaoNoAr } from "@/components/layout/VersaoNoAr"
import { LogoNuFlow } from "@/components/marca/Marca"
import { FUNCAO_LABEL } from "@/lib/pessoas-ui"

const sections = [
  {
    label: "Geral",
    items: [
      { href: "/hoje", label: "Hoje", icon: Home },
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      // Diretoria e gestão (16/12/2026): o que a semana entregou, por departamento.
      { href: "/resumo-semana", label: "Resumo da semana", icon: CalendarCheck },
      // "Meu trabalho" (/meu-trabalho, a lista completa) saiu do menu em 05/10/2026:
      // ficava ao lado de "Hoje" parecendo a mesma coisa. Continua no ar, pelo
      // "Ver meu trabalho →" no fim de Hoje.
      { href: "/agenda", label: "Agenda", icon: CalendarDays },
      { href: "/produtos", label: "Produtos", icon: Package },
      // "Mandar ideia" ocupa o lugar do Banco de Ideias (módulo fora da
      // plataforma desde 09/09): o mesmo banco, agora com a social decidindo.
      { href: "/social/enviar", label: "Mandar ideia", icon: Lightbulb },
      { href: "/mensagens", label: "Mensagens", icon: MessageSquare },
    ],
  },
  {
    label: "Audiovisual",
    items: [
      { href: "/jobs", label: "Gravações Externas", icon: ClipboardList },
      { href: "/demandas", label: "Demandas", icon: Film },
      { href: "/coberturas", label: "Coberturas", icon: CalendarRange },
      { href: "/aprovacoes", label: "Aprovações", icon: ClipboardCheck },
      { href: "/biblioteca", label: "Biblioteca", icon: PlayCircle },
      // Módulo "acervo": só aparece onde o Giovani ligou (hoje, a Contourline).
      { href: "/acervo", label: "Acervo de vídeos", icon: Clapperboard },
      // Externo = contratado por diária; interno = time da casa. O sistema inteiro
      // diz "videomaker interno" e "videomaker externo", e só isso — eram cinco
      // nomes para duas coisas, e cada tela usava um.
      { href: "/videomakers", label: "Videomakers Externos", icon: Camera },
      { href: "/equipe", label: "Videomakers Internos", icon: Users },
      { href: "/custos", label: "Custos", icon: DollarSign },
      // Gestão e financeiro (verCustos): quem mandou a nota e se já foi paga (12/11/2026).
      { href: "/notas-fiscais", label: "Notas Fiscais", icon: FileText },
      { href: "/historico/audiovisual", label: "Histórico", icon: Archive },
    ],
  },
  {
    label: "Growth",
    items: [
      { href: "/design", label: "Demandas", icon: Sparkles },
      { href: "/aprovacoes/growth", label: "Aprovações", icon: ClipboardCheck },
      { href: "/galeria-artes", label: "Galeria Criativos", icon: ImageIcon },
      { href: "/historico/growth", label: "Histórico", icon: Archive },
      { href: "/growth/equipe", label: "Equipe Growth", icon: Users },
      { href: "/configuracoes/linhas-projetos", label: "Linhas / Projetos", icon: Layers },
    ],
  },
  {
    // Área própria desde 05/10/2026, no mesmo molde de Audiovisual e Growth.
    label: "Social Media",
    items: [
      { href: "/social", label: "Planejamento", icon: CalendarRange },
      { href: "/social/aprovacoes", label: "Aprovações", icon: ClipboardCheck },
      { href: "/social/equipe", label: "Equipe", icon: Users },
      { href: "/historico/social", label: "Histórico", icon: Archive },
    ],
  },
  {
    label: "Eventos",
    items: [
      { href: "/eventos", label: "Eventos", icon: PartyPopper },
      { href: "/fornecedores", label: "Fornecedores", icon: Truck },
      { href: "/produtos-servico", label: "Produtos & Serviços", icon: Boxes },
    ],
  },
  {
    label: "Analytics",
    items: [
      { href: "/alertas", label: "Alertas", icon: Bell },
      // A fila de avisos não entregues só era alcançável por um badge que sumia
      // depois de 24 h — e /mensagens, a outra porta, está congelada. Resultado:
      // 716 mensagens falharam em 30 dias sem ninguém ver. Agora tem porta fixa.
      { href: "/mensagens-falhadas", label: "Avisos não entregues", icon: MessageSquareWarning },
      { href: "/relatorios", label: "Relatórios", icon: BarChart2 },
      // Era item fixo do audiovisual: um relatório de diagnóstico promovido ao menu
      // principal. Continua acessível, mas junto dos outros relatórios.
    ],
  },
  {
    // Acima das empresas: só aparece para quem administra a PLATAFORMA. A
    // autorização de verdade está no servidor (requireSuperAdmin + notFound na
    // página); esconder o link é conveniência, não proteção.
    label: "Plataforma",
    superAdmin: true,
    items: [
      { href: "/admin/organizacoes", label: "Empresas do SaaS", icon: Building2 },
      { href: "/admin/leads", label: "Interessados", icon: Inbox },
      { href: "/admin/contestacoes", label: "Contestações da rede", icon: Flag },
    ],
  },
  {
    label: "Sistema",
    items: [
      { href: "/usuarios", label: "Usuários", icon: UserCog },
      // O histórico existia só dentro do card: não havia como responder "o que
      // mudou ontem" nem "o que fulano fez". Restrito a gestor pela própria rota.
      { href: "/auditoria", label: "Registro de Auditoria", icon: ScrollText },
      { href: "/configuracoes", label: "Configurações", icon: Settings },
      // Terceirizar execução para outra empresa começa aqui: sem parceria
      // aceita pelos dois lados, o botão de terceirizar nem aparece no card.
      { href: "/parcerias", label: "Compartilhamento", icon: Handshake },
    ],
  },
]

export function Sidebar() {
  const pathname = usePathname()
  const [expanded, setExpanded] = useState<{ path: string; label: string | null } | null>(null)
  const activeHref = sections.flatMap(section => section.items).filter(item => pathname === item.href || pathname.startsWith(item.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href
  const isItemActive = (href: string) => activeHref === href
  const navigation = sections.map(section => {
    if (section.label === "Geral") return { ...section, items: section.items.filter(item => item.href !== "/produtos") }
    if (section.label === "Growth") return { ...section, items: section.items.filter(item => item.href !== "/configuracoes/linhas-projetos") }
    return section
  }).flatMap(section => section.label === "Geral" ? [section, {
    label: "Produtos",
    items: sections.flatMap(group => group.items).filter(item => ["/produtos", "/configuracoes/linhas-projetos"].includes(item.href)),
  }] : [section])
  const currentSection = navigation.find(section => section.items.some(item => isItemActive(item.href)))?.label ?? "Geral"
  const expandedLabel = expanded?.path === pathname ? expanded.label : currentSection
  const { data: me } = useMe()
  const { aberta, fechar } = useNavegacaoMovel()
  // O papel na empresa ATIVA decide o menu, não o cargo global (`tipo`): o
  // Gabriel é videomaker na Contourline e admin na GH Produção, e até 30/10/2026
  // entrava na GH só com "Minha Área".
  const papel = me?.membership?.papel
  const ehVideomaker = papel === "videomaker"

  const mods = me?.modulos
  // Áreas pela regra única do menu, do dashboard e do histórico.
  const acesso = acessoDasAreas(me)
  const isAdmin = acesso?.gestor ?? false
  const atuaEmGrowth = me?.membership?.areas?.includes("growth") ?? false
  const podeVerGrowth = acesso?.growth ?? false
  const podeGerenciarGrowth = atuaEmGrowth || !!me?.permissoes?.gerenciarDesigners
  // Como no Growth: o cargo abre a área mesmo com permissões gravadas antes de
  // a chave verSocial existir.
  const podeVerSocial = acesso?.social ?? false

  // Filtra itens com base nas permissões
  const canSee = (href: string) => {
    // Módulo que esta empresa não tem some do menu. A verdade é do servidor
    // (/api/me devolve os módulos da empresa ativa); enquanto carrega, `mods`
    // fica indefinido e nada é escondido — piscar item é melhor que piscar menu.
    //
    // A pergunta é feita pelo mesmo `moduloDaRota` que o middleware usa (via
    // rotaDeModuloDesligado, que os botões também usam), e não por href
    // escrito à mão. Era esse o buraco: `/ideias` e `/mensagens`
    // tinham regra própria, `/eventos` era escondido pelo rótulo da seção, e
    // `/coberturas` — que mora em "Audiovisual" e pertence a "eventos" — não
    // batia em nenhuma das duas. Ficou meses no menu de um módulo desligado.
    if (rotaDeModuloDesligado(href, mods)) return false
    // Só a gestão (a rota recusa os outros). Enquanto o perfil carrega, some.
    if (href === "/resumo-semana") return isAdmin
    if (!me?.permissoes) return true // loading → mostra tudo
    if (isAdmin) return true
    // O histórico de cada área aparece exatamente para quem a página aceita.
    if (href === "/historico/audiovisual") return acesso?.audiovisual ?? true
    if (href === "/historico/growth") return podeVerGrowth
    if ((href === "/design" || href === "/galeria-artes") && podeVerGrowth) return true
    if ((href === "/growth/equipe" || href === "/configuracoes/linhas-projetos") && podeGerenciarGrowth) return true
    if ((href.startsWith("/social") && href !== "/social/enviar") || href === "/historico/social") return podeVerSocial
    const key = PERMISSAO_HREF_MAP[href]
    if (!key) return true
    return !!me.permissoes[key]
  }

  return (
    <>
      {/* Fundo escuro só no celular. Clicar fora fecha — é o gesto que a pessoa
          tenta antes de procurar o X. */}
      <div
        onClick={fechar}
        aria-hidden="true"
        className={cn(
          "md:hidden fixed inset-0 z-40 bg-black/60 transition-opacity duration-200",
          aberta ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Gaveta no celular, coluna permanente a partir de md.
          `invisible` quando fechada, e não só `-translate-x-full`: um painel
          fora da tela continua recebendo Tab, e quem navega por teclado cairia
          dentro de um menu invisível. `visibility` tira do foco e ainda anima. */}
      <aside
        id="navegacao-principal"
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-56 bg-zinc-900 flex flex-col border-r border-zinc-800",
          "transition-transform duration-200 ease-out",
          "md:static md:h-screen md:translate-x-0 md:visible md:shrink-0",
          aberta ? "translate-x-0 visible" : "-translate-x-full invisible"
        )}
      >
        {/* Logo + WhatsApp Status */}
        <div className="px-4 py-5 border-b border-zinc-800 space-y-3">
          <div className="flex items-center gap-2.5">
            <LogoNuFlow className="text-white text-lg" />
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar navegação"
              className="md:hidden ml-auto flex items-center justify-center w-11 h-11 -mr-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <WhatsAppStatus />
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {/* Início do sistema, e não do site: desde 03/10 "/" é a landing do
              NuFlow e "/sobre" é a página da produtora. É o mesmo destino do login. */}
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <Home className="w-4 h-4 flex-shrink-0" />
            Página Inicial
          </Link>

          {/* Link exclusivo para videomakers externos */}
          {ehVideomaker && (
            <div>
              <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest px-3 mb-1">
                Minha Área
              </p>
              <div className="space-y-0.5">
                {[
                  { href: "/dashboard", label: "Meu Painel", icon: LayoutDashboard },
                  // Só as gravações em que está escalado — e card com videomaker
                  // externo mora no quadro de Jobs, não no de Demandas, que para
                  // ele ficaria vazio.
                  { href: "/jobs", label: "Minhas Gravações", icon: ClipboardList },
                  { href: "/minhas-notas", label: "Notas Fiscais", icon: FileText },
                  { href: "/minhas-avaliacoes", label: "Minhas avaliações", icon: Star },
                ].map((item) => {
                  const Icon = item.icon
                  const isActive = isItemActive(item.href)
                  return (
                    <Link key={item.href} href={item.href}
                        aria-current={isItemActive(item.href) ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                        isActive ? "bg-white text-zinc-900 font-medium" : "text-zinc-400 hover:text-white hover:bg-zinc-800"
                      )}>
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      {item.label}
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {navigation.map((section) => {
            // Videomaker externo fica na "Minha Área"; a seção da plataforma
            // continua para quem administra a plataforma, em qualquer empresa.
            if (ehVideomaker && !section.superAdmin) return null
            // Módulos congelados — ocultos da navegação (ver src/lib/modulos.ts)
            if (section.label === "Growth" && mods && !mods.growth) return null
            if (section.label === "Eventos" && mods && !mods.eventos) return null

            // Seção da plataforma some para quem não administra a plataforma.
            if (section.superAdmin && !me?.superAdmin) return null
            const visibleItems = section.items.filter((item) => canSee(item.href))
            if (visibleItems.length === 0) return null

            return (
              <div key={section.label}>
                <button type="button" aria-expanded={expandedLabel === section.label}
                    aria-controls={`menu-${section.label.replaceAll(" ", "-")}`}
                    onClick={() => setExpanded({ path: pathname, label: expandedLabel === section.label ? null : section.label })}
                    className="flex items-center justify-between w-full px-3 py-2 text-xs font-semibold text-zinc-300 rounded-lg hover:bg-white/5">
                    {section.label}<ChevronDown className={cn("w-4 h-4 transition-transform", expandedLabel === section.label && "rotate-180")} />
                  </button>
                <div id={`menu-${section.label.replaceAll(" ", "-")}`} hidden={expandedLabel !== section.label} className="space-y-0.5">
                  {(() => {
                    const teamHrefs = ["/videomakers", "/equipe", "/custos", "/notas-fiscais"]
                    const teamItems = section.label === "Audiovisual" ? visibleItems.filter(item => teamHrefs.includes(item.href)) : []
                    const mainItems = visibleItems.filter(item => !teamItems.includes(item))
                    const renderItem = (item: typeof visibleItems[number]) => {
                    const Icon = item.icon
                    const isActive = isItemActive(item.href)

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isItemActive(item.href) ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                          isActive
                            ? "bg-white text-zinc-900 font-medium"
                            : "text-zinc-400 hover:text-white hover:bg-zinc-800"
                        )}
                      >
                        <Icon className="w-4 h-4 flex-shrink-0" />
                        {/* Para quem pede, o Dashboard é a tela dos próprios pedidos. */}
                        {item.href === "/dashboard" && me?.membership?.papel === "solicitante" ? "Meus Pedidos" : item.label}
                      </Link>
                    )
                    }
                    // Catálogo público de vídeos: o servidor só manda o endereço
                    // para quem é da empresa dona do link (ver linkDoCatalogoPublico).
                    // Abre em aba nova, fora do painel, como o cliente vê.
                    const catalogo = section.label === "Audiovisual" ? me?.catalogoPublico : null
                    return <>
                      {mainItems.map(renderItem)}
                      {catalogo && (
                        <a
                          href={catalogo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors text-zinc-400 hover:text-white hover:bg-zinc-800"
                        >
                          <Library className="w-4 h-4 flex-shrink-0" />
                          <span className="flex-1">Catálogo de vídeos</span>
                          <ExternalLink className="w-3.5 h-3.5 flex-shrink-0 opacity-60" aria-hidden="true" />
                          <span className="sr-only">(abre em nova aba)</span>
                        </a>
                      )}
                      {teamItems.length > 0 && <details open={teamItems.some(item => isItemActive(item.href))} className="group/team">
                        <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-md px-3 py-2 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400">
                          <Users className="h-4 w-4 shrink-0" />
                          <span className="flex-1">Equipe audiovisual</span>
                          <ChevronDown className="h-4 w-4 group-open/team:rotate-180" />
                        </summary>
                        <div className="ml-5 border-l border-zinc-700 pl-2 space-y-0.5">{teamItems.map(renderItem)}</div>
                      </details>}
                    </>
                  })()}

                </div>
              </div>
            )
          })}
        </nav>

        {/* User info + Logout */}
        {me && (
          <div className="px-3 py-3 border-t border-zinc-800">
            <div className="flex items-center gap-2 px-2 mb-2">
              <div className="w-7 h-7 rounded-full bg-zinc-700 flex items-center justify-center text-xs font-bold text-white">
                {me.nome?.charAt(0)?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-white font-medium truncate">{me.nome}</p>
                <p className="text-[10px] text-zinc-500">{papel ? FUNCAO_LABEL[papel] ?? papel : ""}</p>
              </div>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors w-full"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        )}

        <VersaoNoAr />
      </aside>
    </>
  )
}
