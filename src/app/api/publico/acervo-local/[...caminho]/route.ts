import { readFile } from "node:fs/promises"
import path from "node:path"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { acessoAoAcervo, empresaDoTokenPublico, MINIATURA_VALIDA, NOME_DO_INDICE, pastaLocalDoAcervo } from "@/lib/acervo-videos"

// SÓ EM DESENVOLVIMENTO (fica sob /api/publico para o link público alcançar sem
// sessão; a rota confere a sessão ou o token sozinha): serve o acervo de uma pasta do Mac (ACERVO_PASTA_LOCAL)
// para testar a tela sem publicar nada no storage. Em produção responde 404.
export async function GET(req: NextRequest, { params }: { params: Promise<{ caminho: string[] }> }) {
  const pasta = pastaLocalDoAcervo()
  if (!pasta) return new NextResponse(null, { status: 404 })
  // Pela sessão (tela do painel) ou pelo token do link público.
  if (!empresaDoTokenPublico(req.nextUrl.searchParams.get("publico"))) {
    const acesso = await acessoAoAcervo(await auth())
    if (acesso instanceof NextResponse) return acesso
  }
  const { caminho } = await params
  let arquivo: string | null = null
  let tipo = "application/json"
  if (caminho.length === 1 && caminho[0] === NOME_DO_INDICE) arquivo = path.join(pasta, NOME_DO_INDICE)
  else if (caminho.length === 2 && caminho[0] === "miniaturas" && MINIATURA_VALIDA.test(caminho[1])) {
    arquivo = path.join(pasta, "miniaturas", caminho[1])
    tipo = "image/jpeg"
  }
  if (!arquivo) return new NextResponse(null, { status: 404 })
  try {
    return new NextResponse(new Uint8Array(await readFile(arquivo)), { headers: { "Content-Type": tipo, "Cache-Control": tipo === "image/jpeg" ? "private, max-age=3600" : "private, no-store" } })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
