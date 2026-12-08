import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { acessoAoAcervo, urlDoIndice } from "@/lib/acervo-videos"

// GET /api/acervo — o endereço (assinado, 6 h) da lista do acervo desta empresa.
// A lista em si (~4 MB) o navegador baixa direto do Supabase, sem passar aqui.
export async function GET() {
  const acesso = await acessoAoAcervo(await auth())
  if (acesso instanceof NextResponse) return acesso
  const indiceUrl = await urlDoIndice(acesso.organizacaoId)
  if (!indiceUrl) return NextResponse.json({ error: "O acervo desta empresa ainda não foi publicado." }, { status: 404 })
  return NextResponse.json({ indiceUrl }, { headers: { "Cache-Control": "private, no-store" } })
}
