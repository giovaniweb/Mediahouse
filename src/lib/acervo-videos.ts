// Acervo de vídeos (tela /acervo): quem pode ver e onde a lista mora.
//
// ONDE MORA. A lista (~4 MB com as transcrições) e as miniaturas (~4 mil JPG,
// 77 MB) ficam no bucket PRIVADO `midia` do Supabase, em
// `org/<organizacaoId>/acervo/`. Nada disso entra no deploy da Vercel, e o
// navegador baixa direto do Supabase por URL assinada: a Vercel só responde
// dois JSON pequenos (o endereço da lista e, a cada 48 cartões, o endereço das
// miniaturas). Publicar uma lista nova não pede deploy: ver
// scripts/acervo/publicar-acervo.mjs.
//
// OS VÍDEOS ficam no Google Drive, que abre para quem tem o link. O login do
// NuFlow é a única trava: a lista, com os IDs do Drive, só sai daqui para quem
// passa por `acessoAoAcervo`.
import { timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import type { Session } from "next-auth"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { getOrgId, semOrg } from "@/lib/org"
import { papelNaOrg } from "@/lib/papel"
import { moduloAtivo } from "@/lib/modulos-org"
import { BUCKET_PRIVADO } from "@/lib/midia"

export const SEM_MODULO_ACERVO = "O Acervo de vídeos não está liberado para esta empresa."

/**
 * Papéis que NÃO veem o acervo. Videomaker (externo ou da equipe, cadastrado
 * como videomaker) tem a própria área e não precisa do arquivo da empresa.
 * Proposta de 08/12/2026, pendente da palavra do Giovani: o resto da empresa
 * (admin, gestor, editor, solicitante) vê.
 */
const PAPEIS_SEM_ACERVO = new Set(["videomaker"])

export function papelVeAcervo(papel: string | null | undefined): boolean {
  return !!papel && !PAPEIS_SEM_ACERVO.has(papel)
}

/** Confere sessão, empresa, módulo e papel. Devolve a empresa ou a resposta de recusa. */
export async function acessoAoAcervo(session: Session | null): Promise<{ organizacaoId: string } | NextResponse> {
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return semOrg()
  if (!(await moduloAtivo(organizacaoId, "acervo"))) return NextResponse.json({ error: SEM_MODULO_ACERVO }, { status: 403 })
  if (!papelVeAcervo(papelNaOrg(session))) return NextResponse.json({ error: "Seu acesso não inclui o Acervo de vídeos." }, { status: 403 })
  return { organizacaoId }
}

export const pastaDoAcervo = (organizacaoId: string) => `org/${organizacaoId}/acervo`
export const NOME_DO_INDICE = "indice.json"

/** Nome de miniatura que o script publica: hash curto + .jpg. Qualquer outra coisa é recusada. */
export const MINIATURA_VALIDA = /^[a-f0-9]{6,64}\.jpg$/

/** Seis horas: a pessoa deixa a aba aberta a tarde inteira buscando vídeo. */
export const VALIDADE_ACERVO_SEGUNDOS = 60 * 60 * 6

/**
 * Em desenvolvimento, `ACERVO_PASTA_LOCAL` aponta para uma pasta com
 * `indice.json` e `miniaturas/` e a tela lê dali (rota /api/publico/acervo-local,
 * que confere a sessão ou o token do link por conta própria). Em
 * produção isto nunca vale.
 */
export function pastaLocalDoAcervo(): string | null {
  if (process.env.NODE_ENV === "production") return null
  return process.env.ACERVO_PASTA_LOCAL || null
}

let _cliente: SupabaseClient | null = null
function storage() {
  if (!_cliente) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return null
    _cliente = createClient(url, key)
  }
  return _cliente.storage.from(BUCKET_PRIVADO)
}

/** URL assinada da lista, ou null se a empresa ainda não tem acervo publicado. */
/** Em desenvolvimento, o link público passa o token adiante para a rota local. */
const doLink = (publico?: string) => (publico ? `publico=${encodeURIComponent(publico)}` : "")

export async function urlDoIndice(organizacaoId: string, publico?: string): Promise<string | null> {
  // Endereço novo a cada vez, como a URL assinada: o navegador nunca usa lista velha.
  if (pastaLocalDoAcervo()) return `/api/publico/acervo-local/${NOME_DO_INDICE}?t=${Date.now()}&${doLink(publico)}`
  const s = storage()
  if (!s) return null
  const { data, error } = await s.createSignedUrl(`${pastaDoAcervo(organizacaoId)}/${NOME_DO_INDICE}`, VALIDADE_ACERVO_SEGUNDOS)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

/** URLs assinadas das miniaturas pedidas (as que não existem ficam de fora). */
export async function urlsDasMiniaturas(organizacaoId: string, arquivos: string[], publico?: string): Promise<Record<string, string>> {
  const validos = [...new Set(arquivos)].filter((a) => MINIATURA_VALIDA.test(a))
  if (!validos.length) return {}
  if (pastaLocalDoAcervo()) return Object.fromEntries(validos.map((a) => [a, `/api/publico/acervo-local/miniaturas/${a}?${doLink(publico)}`]))
  const s = storage()
  if (!s) return {}
  const pasta = `${pastaDoAcervo(organizacaoId)}/miniaturas/`
  const { data, error } = await s.createSignedUrls(validos.map((a) => pasta + a), VALIDADE_ACERVO_SEGUNDOS)
  if (error || !data) return {}
  const r: Record<string, string> = {}
  for (const d of data) if (d.signedUrl && d.path) r[d.path.slice(pasta.length)] = d.signedUrl
  return r
}

// ── Link público (decisão do Giovani, 08/12/2026) ───────────────────────────
//
// O acervo também abre SEM login, por um link com segredo para ele divulgar:
// /v/<token>. Os vídeos já estão publicados e o Drive abre para quem tem o link,
// então o segredo no endereço é a trava; o noindex impede que o Google ache.
//
// Sem migration: o par empresa + token fica na variável de ambiente
// ACERVO_PUBLICO="<organizacaoId>:<token>". Sem a variável, o link não existe
// (toda rota responde 404). Trocar o token derruba o link antigo na hora.

/** Token do link: só letras, números, "_" e "-", com 24 a 128 caracteres. */
export const TOKEN_PUBLICO_VALIDO = /^[A-Za-z0-9_-]{24,128}$/

export const SEM_INDEXAR = "noindex, nofollow, noarchive"

function linkPublicoConfigurado(): { organizacaoId: string; token: string } | null {
  const bruto = process.env.ACERVO_PUBLICO?.trim()
  if (!bruto) return null
  const i = bruto.indexOf(":")
  if (i <= 0) return null
  const organizacaoId = bruto.slice(0, i), token = bruto.slice(i + 1)
  if (!/^[a-z0-9]{20,40}$/.test(organizacaoId) || !TOKEN_PUBLICO_VALIDO.test(token)) return null
  return { organizacaoId, token }
}

/** A empresa do link público, se o token bater (comparação em tempo constante). */
export function empresaDoTokenPublico(token: string | null | undefined): string | null {
  const cfg = linkPublicoConfigurado()
  if (!cfg || !token || !TOKEN_PUBLICO_VALIDO.test(token)) return null
  const a = Buffer.from(token), b = Buffer.from(cfg.token)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return cfg.organizacaoId
}

// ── Item "Catálogo de vídeos" no menu (pedido do Giovani, 11/12/2026) ──────
//
// Sem o link à mão ele não tinha como abrir o catálogo. O endereço é montado
// AQUI, no servidor, e só sai em /api/me para quem é da empresa dona do token:
// nas outras empresas a resposta não traz nada, e o token nunca chega ao
// navegador delas. Não depende do módulo `acervo` (a tela /acervo do painel),
// que continua desligado: o item abre a página pública.

/**
 * Quem vê o item: membro da empresa dona do link, com papel que vê o acervo
 * (videomaker não vê) e que enxerga a seção Audiovisual do menu pela mesma
 * conta de `acessoDasAreas` (gestão, sem área marcada ou com audiovisual).
 * Devolve o caminho `/v/<token>`, ou null.
 */
export function linkDoCatalogoPublico(quem: {
  organizacaoId: string | null | undefined
  papel: string | null | undefined
  areas?: string[] | null
}): string | null {
  const cfg = linkPublicoConfigurado()
  if (!cfg || !quem.organizacaoId || quem.organizacaoId !== cfg.organizacaoId) return null
  if (!papelVeAcervo(quem.papel)) return null
  const areas = quem.areas ?? []
  const veAudiovisual = ["admin", "gestor"].includes(quem.papel!) || areas.length === 0 || areas.includes("audiovisual")
  return veAudiovisual ? `/v/${cfg.token}` : null
}
