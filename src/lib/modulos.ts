// Catálogo de módulos e o que cada um cobre.
//
// Até 25/08/2026 isto era quatro booleanos em código, iguais para todas as
// empresas: desligar Eventos de um cliente significava desligar de todos, e
// subir deploy. Com o SaaS, cada assinatura compra um conjunto diferente.
//
// A separação que importa:
//
//   DISPONIVEL_NA_PLATAFORMA  o módulo existe como produto? `false` esconde de
//                             TODO MUNDO, inclusive de quem já pagou — é chave
//                             geral, não plano. Serve para código que ainda não
//                             está pronto para cliente nenhum.
//
//   PADRAO_MODULOS            para uma empresa que nunca teve o módulo decidido
//                             explicitamente. Empresa nova nasce com isto, sem
//                             precisar de INSERT nenhum.
//
// O ligado/desligado POR EMPRESA vive no banco (ModuloOrganizacao) e é lido por
// src/lib/modulos-org.ts. Aqui não há estado de cliente.

export type Modulo = "growth" | "eventos" | "ideias" | "mensagens" | "cutflow" | "conversao" | "rede" | "cobranca" | "acervo" | "resumo"

export const MODULOS: { chave: Modulo; nome: string; descricao: string }[] = [
  { chave: "growth", nome: "Growth / Conteúdos", descricao: "Área de design, kanban próprio e galeria de criativos." },
  { chave: "eventos", nome: "Eventos", descricao: "Coberturas, portal de campo, fornecedores e produtos de evento." },
  { chave: "ideias", nome: "Banco de Ideias", descricao: "Registro de ideias que viram demanda." },
  { chave: "mensagens", nome: "Mensagens", descricao: "Central de mensagens do WhatsApp." },
  { chave: "cutflow", nome: "Cutflow", descricao: "Plugin do Premiere que edita os cards atribuídos ao editor Cutflow." },
  { chave: "conversao", nome: "Conversão de vídeo", descricao: "Gera a versão leve dos vídeos finais (.mov e afins) para assistir no navegador, dentro da franquia de armazenamento." },
  { chave: "rede", nome: "Videomakers da rede", descricao: "Buscar os videomakers da rede do NuFlow que não são da empresa, ver o score e convidar; quem aceita entra na lista. Desligado, a empresa trabalha só com os próprios videomakers." },
  { chave: "cobranca", nome: "Cobrança a quem pediu", descricao: "Uma vez por dia, pelo WhatsApp, cobra quem pediu a demanda até aprovar (coluna Aprovação) ou marcar como postado (Para Postar, com link sem login). Da 2ª cobrança em diante vai com a arte de brincadeira do VideoSPC/ArteSERASA." },
  { chave: "acervo", nome: "Acervo de vídeos", descricao: "Busca e download do acervo de vídeos da empresa guardado no Google Drive: pelo nome ou pelo que é dito no vídeo, com miniatura e link direto. A lista é publicada por script (scripts/acervo/publicar-acervo.mjs)." },
  { chave: "resumo", nome: "Relatório de sexta", descricao: "Toda sexta às 17h (São Paulo), manda pelo WhatsApp a imagem do resumo da semana de cada departamento para quem a gestão escolheu em Resumo da semana. A página do resumo existe com ou sem o módulo: ele liga só o envio." },
]

/**
 * Existe como produto? `false` esconde de todo mundo, inclusive de quem
 * comprou. Eventos segue indisponível: o código existe e os dados também, mas
 * o módulo não está pronto para ser vendido.
 *
 * Ideias desligado em 09/09/2026 para o piloto: a base tinha dois registros, um
 * deles descartado, e a tela ainda anunciava "Todas (1)". Um destino de menu
 * permanente custa mais atenção do que devolve enquanto for isso. Os registros
 * continuam no banco — desligar módulo esconde rota, não apaga dado.
 */
export const DISPONIVEL_NA_PLATAFORMA: Record<Modulo, boolean> = {
  growth: true,
  eventos: false,
  ideias: false,
  mensagens: false,
  cutflow: true,
  conversao: true,
  rede: true,
  cobranca: true,
  acervo: true,
  resumo: true,
}

/** O que uma empresa recebe quando ninguém decidiu nada para ela. */
export const PADRAO_MODULOS: Record<Modulo, boolean> = {
  growth: true,
  eventos: false,
  ideias: false,
  mensagens: false,
  // Cutflow (30/09/2026): começa desligado. Por ora é do time e de pessoas de
  // confiança; liga por empresa quando a assinatura incluir o plugin.
  cutflow: false,
  // Conversão de vídeo (Onda 2A, 21/10/2026): faz parte do pacote. Desligar
  // aqui, por empresa, para de gerar versão leve; não esconde tela nenhuma.
  conversao: true,
  // Videomakers da rede (13/11/2026): acesso pago, ligado pelo super-admin.
  // Empresa nova nasce SEM a rede; as que já existiam receberam a linha ligada
  // na migration 20261127120000 (menos a GH Produção). Ver
  // src/lib/videomakers-da-rede.ts.
  rede: false,
  // Cobrança diária a quem pediu (25/11/2026): nasce desligada em toda empresa;
  // o Giovani liga no Super Admin. COBRANCA_SOLICITANTE=desligado corta em
  // todas de uma vez (src/lib/cobranca-solicitante.ts).
  cobranca: false,
  // Acervo de vídeos (08/12/2026): é o acervo de UMA empresa (o da Contourline,
  // 4.040 vídeos no Drive). Nasce desligado; o Giovani liga no Super Admin só
  // onde houver acervo publicado.
  acervo: false,
  // Relatório de sexta (16/12/2026): a imagem do resumo da semana pelo
  // WhatsApp. Nasce desligado em toda empresa; o Giovani liga no Super Admin
  // depois de ver a imagem (src/lib/resumo-semana-envio.ts).
  resumo: false,
}

// Rotas (páginas + APIs) de cada módulo. O bloqueio cobre o caminho exato e
// tudo abaixo dele.
export const ROTAS_POR_MODULO: Record<Modulo, string[]> = {
  growth: ["/design", "/galeria-artes", "/historico/growth"],
  // Coberturas e o portal de campo entraram aqui em 09/09/2026. O módulo já
  // estava indisponível e a descrição já dizia "Coberturas" — só faltava a rota
  // na lista, então `/coberturas` seguiu no ar enquanto `/eventos` sumia. O
  // portal `/campo` vem junto porque é uma casca de coberturas: das cinco
  // chamadas que ele faz, três são /api/coberturas.
  //
  // `/api/publico/cobertura/**` fica DE FORA de propósito: é o link que o
  // cliente já recebeu. Desligar o módulo não pode quebrar o que já foi enviado.
  eventos: [
    "/eventos", "/fornecedores", "/produtos-servico", "/coberturas", "/campo",
    "/api/eventos", "/api/fornecedores", "/api/produtos-servico",
    "/api/coberturas", "/api/campo",
  ],
  ideias: ["/ideias", "/api/ideias"],
  // Só a página; NÃO bloquear /api/whatsapp, usado pelas notificações automáticas.
  mensagens: ["/mensagens"],
  // As rotas do plugin conferem o módulo por empresa na própria rota (a sessão do
  // plugin é Bearer, não cookie). A página de autorização também.
  cutflow: ["/cutflow", "/api/cutflow"],
  // Sem tela própria: o conversor roda por trás (src/lib/midia-worker.ts).
  conversao: [],
  // A busca da rede e o convite (Onda 2B) são do módulo: sem ele, a tela some
  // do menu e dos botões e as duas rotas respondem 403. O resto da rede some de
  // dentro das listas, buscas e da escala (src/lib/videomakers-da-rede.ts).
  // A rota do PROFISSIONAL (/api/me/rede: convites, contestar, sair da rede)
  // fica de fora: é dele, não da empresa que o convidou.
  rede: ["/videomakers/rede", "/api/rede/videomakers", "/api/rede/convites"],
  // Sem tela própria: roda na rotina "cobranca" e na ficha do card. A página
  // pública /postado fica de fora, como o link que o cliente já recebeu.
  cobranca: [],
  // A tela e as duas rotas que ela chama (lista assinada e miniaturas).
  acervo: ["/acervo", "/api/acervo"],
  // Sem rota própria: a página /resumo-semana é da gestão com ou sem o módulo,
  // que liga só o envio de sexta (rotina "resumo-semana").
  resumo: [],
}

/** A que módulo um caminho pertence, se pertencer a algum. */
export function moduloDaRota(pathname: string): Modulo | null {
  for (const [chave, rotas] of Object.entries(ROTAS_POR_MODULO) as [Modulo, string[]][]) {
    if (rotas.some((p) => pathname === p || pathname.startsWith(p + "/"))) return chave
  }
  return null
}

/**
 * O caminho é de um módulo que esta empresa NÃO tem? É a pergunta do menu, e a
 * de todo botão que leva para fora da tela (ex.: "Abrir evento" no detalhe da
 * demanda): um botão para rota bloqueada só devolve a pessoa ao Dashboard.
 *
 * `modulos` indefinido = perfil ainda carregando, e aí a resposta é "não se
 * sabe" (false). O menu prefere mostrar a piscar; um botão que leva a módulo
 * deve esperar o perfil (`modulos && !rotaDeModuloDesligado(...)`).
 */
export function rotaDeModuloDesligado(pathname: string, modulos: Partial<Record<Modulo, boolean>> | null | undefined): boolean {
  const modulo = moduloDaRota(pathname)
  return modulo !== null && !!modulos && !modulos[modulo]
}

/**
 * Bloqueio GLOBAL — o que nem existe como produto.
 *
 * É o que roda no middleware (`auth.config.ts`), que é edge-safe e não fala com
 * o Prisma: ali só dá para saber o que está desligado para todo mundo. O
 * desligado por EMPRESA é conferido do lado Node, em modulos-org.ts.
 */
export function rotaIndisponivelNaPlataforma(pathname: string): boolean {
  const modulo = moduloDaRota(pathname)
  return modulo !== null && !DISPONIVEL_NA_PLATAFORMA[modulo]
}
