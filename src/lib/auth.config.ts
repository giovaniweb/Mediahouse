import type { NextAuthConfig } from "next-auth"
import { SignJWT, jwtVerify } from "jose"
import type { JWT } from "next-auth/jwt"
import { rotaIndisponivelNaPlataforma } from "@/lib/modulos"

// Gera uma chave de 32 bytes a partir do secret (compatível com HS256)
function getSecretKey(secret: string | Uint8Array) {
  if (typeof secret === "string") {
    return new TextEncoder().encode(secret.slice(0, 32).padEnd(32, "0"))
  }
  return secret
}

// Edge-safe config: sem bcrypt, sem Prisma, sem Node.js APIs
export const authConfig: NextAuthConfig = {
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
  trustHost: true,
  // JWT compacto (HS256) — muito menor que o JWE padrão do NextAuth v5
  jwt: {
    async encode({ token, secret }) {
      const key = getSecretKey(Array.isArray(secret) ? secret[0] : secret)
      return new SignJWT(token as unknown as Record<string, unknown>)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("30d")
        .sign(key)
    },
    async decode({ token, secret }) {
      if (!token) return null
      try {
        const key = getSecretKey(Array.isArray(secret) ? secret[0] : secret)
        const { payload } = await jwtVerify(token, key)
        return payload as unknown as JWT
      } catch {
        return null
      }
    },
  },
  providers: [], // providers com bcrypt/prisma ficam em auth.ts (Node.js only)
  callbacks: {
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user
      const { pathname } = request.nextUrl

      // Identidade pública: sem isto, a prévia de um link compartilhado no
      // WhatsApp pedia login para buscar o logo e saía sem imagem. A arte de
      // compartilhamento da área de cada empresa já passa por "/c".
      if (["/logo.png", "/icon.svg", "/favicon-16.png", "/favicon-32.png", "/apple-touch-icon.png",
        "/icon-192.png", "/icon-512.png", "/manifest.json",
        "/opengraph-image", "/twitter-image"].includes(pathname)) return true

      // Rotas públicas — não precisam de autenticação
      const publicPaths = [
        "/",              // landing do NuFlow (a página da produtora segue em /sobre)
        "/login",
        "/esqueci-senha",
        "/redefinir-senha",
        "/avaliar",           // avaliação pública de videomaker via QR
        "/avaliar-editor",    // avaliação pública de editor
        "/cadastrar-demanda", // formulário público de demanda
        "/cadastrar-videomaker", // cadastro público de videomaker
        "/comecar",           // formulário de interesse da landing (só insere em leads_comerciais)
        "/c",                 // área pública de cada empresa (/c/<slug>); /painel confere a sessão por conta própria
        "/sobre",             // página pública sobre
        "/aprovar",           // aprovação de vídeo pelo cliente
        "/api/aprovacao-video", // API da aprovação pública (GET token + POST aprovar/feedback)
        "/postado",           // "foi postado" da cobrança a quem pediu (token; API em /api/publico/postagem)
        "/api/transcode",     // callback do worker de transcodificação (protegido por secret)
        "/api/auth",
        "/api/publico",
        "/api/whatsapp/webhook", // webhook da Evolution API — único /api/whatsapp/* sem sessão
        "/api/cron",          // cron jobs — acesso externo (Vercel)
        "/api/fabricantes",   // lista fabricantes (usado no form público)
        "/convite",           // convite público de videomaker
        "/nf-upload",         // upload público de nota fiscal
        "/api/convites",      // API de convites (aceitar/recusar)
        "/api/nf-upload",     // API de upload de NF
        "/api/me",            // dados do usuário logado
        "/api/permissoes",    // permissões do usuário
        "/galeria",           // portfólio de entregas explicitamente publicadas
        "/e",                 // página pública de download de eventos
        "/api/publico/cobertura", // API pública de coberturas
        "/fornecedor",        // portal público do fornecedor (token)
        "/relatorio-executivo", // relatório executivo público (visualização externa)
        "/api/mcp",           // servidor MCP remoto (autenticado por Bearer token da org)
        // Plugin do Premiere: sessão própria (Bearer), conferida em lib/cutflow.ts.
        // /api/cutflow/autorizar confere a sessão do navegador na própria rota.
        "/api/cutflow",
        "/d",                 // acompanhamento público de demanda (token opt-in, read-only)
        "/v",                 // link público do Acervo de vídeos (/v/<token>; API em /api/publico/acervo)
        "/api/health",        // liveness p/ monitoramento — não devolve dado de negócio
        // Mídia privada. Passa pelo middleware porque a página pública de
        // aprovação (sem conta) precisa alcançá-la com `?token=`. A rota NÃO é
        // aberta: confere escopo do objeto para sessão/token ou publicação
        // explícita, e devolve 404 para todo o resto.
        "/api/midia",
        // Documentos jurídicos (Onda 3): quem ainda não tem conta precisa ler
        // antes de aceitar, no cadastro de profissional e no primeiro acesso.
        "/termos",
        "/privacidade",
        "/dpa",
        "/profissionais/termos",
        "/profissionais/avaliacoes",
      ]
      const isPublic = publicPaths.some(
        (p) => pathname === p || pathname.startsWith(p + "/")
      )

      if (isPublic) {
        // Usuário já logado tentando acessar /login → manda pro dashboard
        if (isLoggedIn && pathname === "/login") {
          return Response.redirect(new URL("/dashboard", request.nextUrl))
        }
        return true
      }

      // Bloqueia não-logados em todas as outras rotas.
      if (!isLoggedIn) {
        // Rota de API precisa de 401 JSON, não do redirect para /login.
        // Devolvendo `false` o next-auth respondia 307: o fetch de GET seguia o
        // redirect e recebia o HTML da página de login (o `res.json()` estourava
        // e a tela esvaziava), e o POST virava `POST /login` → 405. A sessão caía
        // no meio do preenchimento e o usuário só via "erro ao salvar".
        if (pathname.startsWith("/api/")) {
          return new Response(
            JSON.stringify({ error: "Sua sessão expirou. Entre novamente para continuar.", sessaoExpirada: true }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          )
        }
        return false // página: next-auth redireciona para a tela de login
      }

      // Módulo que não existe como produto — desligado para TODO MUNDO, ver
      // DISPONIVEL_NA_PLATAFORMA. É só o que o middleware consegue conferir:
      // ele roda no edge e não alcança o banco. O desligado por EMPRESA (planos)
      // é conferido do lado Node, em src/lib/modulos-org.ts.
      if (rotaIndisponivelNaPlataforma(pathname)) {
        if (pathname.startsWith("/api/")) {
          return new Response(
            JSON.stringify({ error: "Módulo desativado" }),
            { status: 403, headers: { "Content-Type": "application/json" } }
          )
        }
        return Response.redirect(new URL("/dashboard", request.nextUrl))
      }

      // Não há mais desvio por User-Agent. Até 09/09/2026, quem abrisse
      // /dashboard de um celular era mandado para /campo — um portal de
      // Coberturas. O desvio escondia o problema em UMA porta: quem abria
      // /demandas ou /jobs por link de WhatsApp caía no shell de desktop com a
      // lateral fixa de 224px ocupando 57% de uma tela de 390px.
      //
      // Agora /campo saiu junto com o módulo de eventos e a lateral virou
      // gaveta (ver Sidebar.tsx). O celular vê o mesmo produto que o desktop,
      // com as mesmas permissões — que é o que o desvio nunca garantiu.
      return true
    },
    async jwt({ token, user }) {
      if (user) {
        token.tipo = (user as { tipo: string }).tipo
        token.id = user.id
        token.organizacaoId = (user as { organizacaoId?: string | null }).organizacaoId ?? null
        token.papel = (user as { papel?: string | null }).papel ?? null
      }
      // Remove image/picture do token — avatares base64 tornam o JWT enorme (>200KB)
      delete token.picture
      token.image = undefined
      return token
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string
        session.user.tipo = token.tipo as string
        session.user.organizacaoId = (token.organizacaoId as string | null) ?? null
        session.user.papel = (token.papel as string | null) ?? null
      }
      return session
    },
  },
}
