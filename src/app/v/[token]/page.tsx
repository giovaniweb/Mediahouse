import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { empresaDoTokenPublico } from "@/lib/acervo-videos"
import { AcervoVideos } from "@/components/acervo/AcervoVideos"

export const dynamic = "force-dynamic"

// O link público do Acervo de vídeos (ver lib/acervo-videos.ts): sem login, sem
// o painel em volta, fora do Google.
export const metadata: Metadata = {
  title: "Acervo de vídeos · NuFlow",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
}

export default async function AcervoPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!empresaDoTokenPublico(token)) notFound()
  return <AcervoVideos publico={token} />
}
