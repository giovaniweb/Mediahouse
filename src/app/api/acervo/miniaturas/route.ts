import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { acessoAoAcervo, urlsDasMiniaturas } from "@/lib/acervo-videos"

/** A tela pede as miniaturas de 48 em 48, conforme rola; 100 dá folga. */
const MAXIMO_POR_PEDIDO = 100

// POST /api/acervo/miniaturas { arquivos: ["ab12cd34ef56.jpg", ...] }
// Devolve { urls: { arquivo: url assinada } }, numa ida só ao Supabase.
export async function POST(req: NextRequest) {
  const acesso = await acessoAoAcervo(await auth())
  if (acesso instanceof NextResponse) return acesso
  const body = await req.json().catch(() => null)
  const arquivos = Array.isArray(body?.arquivos) ? body.arquivos.filter((a: unknown): a is string => typeof a === "string") : null
  if (!arquivos || arquivos.length > MAXIMO_POR_PEDIDO) {
    return NextResponse.json({ error: `Envie de 1 a ${MAXIMO_POR_PEDIDO} miniaturas por vez.` }, { status: 400 })
  }
  const urls = await urlsDasMiniaturas(acesso.organizacaoId, arquivos)
  return NextResponse.json({ urls }, { headers: { "Cache-Control": "private, no-store" } })
}
