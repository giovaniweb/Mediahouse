import { NextRequest, NextResponse } from "next/server"
import { barrarTokenPublico } from "@/lib/limite-publico"
import { empresaDoTokenPublico, SEM_INDEXAR, urlDoIndice } from "@/lib/acervo-videos"

// GET /api/publico/acervo/<token> — o link público do Acervo (/v/<token>), sem
// login. Devolve só o endereço assinado da lista; o navegador baixa a lista
// direto do Supabase. Token errado ou link desligado: 404, igual a rota que
// não existe.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const barrado = await barrarTokenPublico(req.headers, "acervo", "leitura")
  if (barrado) return barrado
  const { token } = await params
  const organizacaoId = empresaDoTokenPublico(token)
  if (!organizacaoId) return NextResponse.json({ error: "Não encontrado" }, { status: 404, headers: { "X-Robots-Tag": SEM_INDEXAR } })
  const indiceUrl = await urlDoIndice(organizacaoId, token)
  if (!indiceUrl) return NextResponse.json({ error: "O acervo ainda não foi publicado." }, { status: 404, headers: { "X-Robots-Tag": SEM_INDEXAR } })
  return NextResponse.json({ indiceUrl }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": SEM_INDEXAR } })
}
