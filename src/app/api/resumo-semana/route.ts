import { NextResponse, type NextRequest } from "next/server"
import { requireAcesso } from "@/lib/acesso"
import { comOrg } from "@/lib/org-contexto"
import { moduloAtivo } from "@/lib/modulos-org"
import { fichaDaSemana, type AreaDoResumo } from "@/lib/resumo-semana"
import { lerSemana } from "@/lib/semana"

// GET /api/resumo-semana?semana=AAAA-MM-DD — o resumo da semana (segunda a
// domingo, São Paulo) que contém o dia; sem o parâmetro, a semana atual.
//
// Só para a diretoria e a gestão: papel admin ou gestor NA EMPRESA ATIVA, lido
// do vínculo no banco (requireAcesso), nunca do cargo global. Videomaker
// externo, solicitante, empresa parceira e o restante da equipe recebem 403 —
// a ficha mostra números da empresa inteira e nomes de quem fez.
export async function GET(req: NextRequest) {
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  if (!["admin", "gestor"].includes(acesso.papel)) return NextResponse.json({ error: "Sem permissão" }, { status: 403 })

  const agora = new Date()
  const semana = lerSemana(req.nextUrl.searchParams.get("semana"), agora)
  if (!semana) return NextResponse.json({ error: "Semana inválida" }, { status: 400 })

  const { organizacaoId } = acesso
  const temGrowth = await comOrg(organizacaoId, () => moduloAtivo(organizacaoId, "growth"))
  const areas: AreaDoResumo[] = temGrowth ? ["audiovisual", "growth"] : ["audiovisual"]
  const fichas = await Promise.all(areas.map((area) => fichaDaSemana(organizacaoId, area, semana, agora)))
  return NextResponse.json({ semana, fichas }, { headers: { "Cache-Control": "private, no-store" } })
}
