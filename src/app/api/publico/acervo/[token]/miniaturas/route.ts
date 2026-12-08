import { NextRequest, NextResponse } from "next/server"
import { barrarTokenPublico } from "@/lib/limite-publico"
import { empresaDoTokenPublico, SEM_INDEXAR, urlsDasMiniaturas } from "@/lib/acervo-videos"

const MAXIMO_POR_PEDIDO = 100

// POST /api/publico/acervo/<token>/miniaturas { arquivos: [...] } — as
// miniaturas do link público, por URL assinada, de 48 em 48 conforme rola.
// Teto por IP separado do da lista: quem rola o acervo inteiro faz ~85 pedidos.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const barrado = await barrarTokenPublico(req.headers, "acervo-miniaturas", "leitura")
  if (barrado) return barrado
  const { token } = await params
  const organizacaoId = empresaDoTokenPublico(token)
  if (!organizacaoId) return NextResponse.json({ error: "Não encontrado" }, { status: 404, headers: { "X-Robots-Tag": SEM_INDEXAR } })
  const body = await req.json().catch(() => null)
  const arquivos = Array.isArray(body?.arquivos) ? body.arquivos.filter((a: unknown): a is string => typeof a === "string") : null
  if (!arquivos || arquivos.length > MAXIMO_POR_PEDIDO) {
    return NextResponse.json({ error: `Envie de 1 a ${MAXIMO_POR_PEDIDO} miniaturas por vez.` }, { status: 400 })
  }
  const urls = await urlsDasMiniaturas(organizacaoId, arquivos, token)
  return NextResponse.json({ urls }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": SEM_INDEXAR } })
}
