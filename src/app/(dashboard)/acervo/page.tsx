import { redirect } from "next/navigation"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { acessoAoAcervo } from "@/lib/acervo-videos"
import { AcervoVideos } from "@/components/acervo/AcervoVideos"

export const dynamic = "force-dynamic"

export default async function AcervoPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=%2Facervo")
  // Empresa sem o módulo, ou papel sem acesso: volta ao início, como as outras
  // telas de módulo desligado.
  if ((await acessoAoAcervo(session)) instanceof NextResponse) redirect("/dashboard")
  return <AcervoVideos />
}
