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
 * `indice.json` e `miniaturas/` e a tela lê dali (rota /api/acervo/local). Em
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
export async function urlDoIndice(organizacaoId: string): Promise<string | null> {
  // Endereço novo a cada vez, como a URL assinada: o navegador nunca usa lista velha.
  if (pastaLocalDoAcervo()) return `/api/acervo/local/${NOME_DO_INDICE}?t=${Date.now()}`
  const s = storage()
  if (!s) return null
  const { data, error } = await s.createSignedUrl(`${pastaDoAcervo(organizacaoId)}/${NOME_DO_INDICE}`, VALIDADE_ACERVO_SEGUNDOS)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

/** URLs assinadas das miniaturas pedidas (as que não existem ficam de fora). */
export async function urlsDasMiniaturas(organizacaoId: string, arquivos: string[]): Promise<Record<string, string>> {
  const validos = [...new Set(arquivos)].filter((a) => MINIATURA_VALIDA.test(a))
  if (!validos.length) return {}
  if (pastaLocalDoAcervo()) return Object.fromEntries(validos.map((a) => [a, `/api/acervo/local/miniaturas/${a}`]))
  const s = storage()
  if (!s) return {}
  const pasta = `${pastaDoAcervo(organizacaoId)}/miniaturas/`
  const { data, error } = await s.createSignedUrls(validos.map((a) => pasta + a), VALIDADE_ACERVO_SEGUNDOS)
  if (error || !data) return {}
  const r: Record<string, string> = {}
  for (const d of data) if (d.signedUrl && d.path) r[d.path.slice(pasta.length)] = d.signedUrl
  return r
}
