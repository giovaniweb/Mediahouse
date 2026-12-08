import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Necessário para Prisma no Vercel (evita erro de bundling)
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  // A arte dos avisos do WhatsApp (lib/avisos-arte-imagem.tsx) lê as cenas e a
  // fonte do disco na hora de mandar. O envio roda no after() de qualquer rota de
  // API e no cron, então as cenas vão junto das funções de API.
  outputFileTracingIncludes: {
    "/api/**/*": ["./public/avisos/cenas/*.jpg", "./public/fonts/montserrat/montserrat-700.ttf"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
  // Link público do Acervo de vídeos (/v/<token>): fora do Google e sem
  // vazar o token no Referer quando a pessoa clica no link do Drive.
  async headers() {
    return [{
      source: "/v/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }]
  },
  // Aumenta o limite de body para upload de PDFs (padrão é 4MB)
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
