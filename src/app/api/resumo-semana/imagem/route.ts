import { NextResponse, type NextRequest } from "next/server"
import { requireAcesso } from "@/lib/acesso"
import { comOrg } from "@/lib/org-contexto"
import { moduloAtivo } from "@/lib/modulos-org"
import { fichaDaSemana } from "@/lib/resumo-semana"
import { nomeDoArquivo, pngDoResumo } from "@/lib/resumo-semana-imagem"
import { lerSemana } from "@/lib/semana"

// GET /api/resumo-semana/imagem?area=audiovisual|growth&semana=AAAA-MM-DD[&baixar=1]
// A ficha da semana como PNG: a mesma imagem que o relatório de sexta manda pelo
// WhatsApp. Mesma porta da página do resumo: só admin ou gestor da empresa ativa.
export const runtime = "nodejs"

export async function GET(req: NextRequest) {
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  if (!["admin", "gestor"].includes(acesso.papel)) return NextResponse.json({ error: "Sem permissão" }, { status: 403 })

  const sp = req.nextUrl.searchParams
  const area = sp.get("area")
  if (area !== "audiovisual" && area !== "growth") return NextResponse.json({ error: "Departamento inválido" }, { status: 400 })
  const agora = new Date()
  const semana = lerSemana(sp.get("semana"), agora)
  if (!semana) return NextResponse.json({ error: "Semana inválida" }, { status: 400 })

  const { organizacaoId } = acesso
  if (area === "growth" && !(await comOrg(organizacaoId, () => moduloAtivo(organizacaoId, "growth")))) {
    return NextResponse.json({ error: "O módulo Growth está desligado" }, { status: 404 })
  }
  const ficha = await fichaDaSemana(organizacaoId, area, semana, agora)
  const png = await pngDoResumo(ficha)
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      ...(sp.get("baixar") ? { "Content-Disposition": `attachment; filename="${nomeDoArquivo(ficha)}"` } : {}),
    },
  })
}
