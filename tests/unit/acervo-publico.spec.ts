import { afterEach, describe, expect, it, vi } from "vitest"
import { empresaDoTokenPublico, SEM_INDEXAR } from "@/lib/acervo-videos"
import config from "../../next.config"

const ORG = "cmabcdefghijklmnopqrstuv"
const TOKEN = "Kx9_rT2-vQ8wLm3nZp7yB4cD6fG1hJ0s"

afterEach(() => { vi.unstubAllEnvs() })

describe("link público do acervo", () => {
  it("token certo abre a empresa configurada", () => {
    vi.stubEnv("ACERVO_PUBLICO", `${ORG}:${TOKEN}`)
    expect(empresaDoTokenPublico(TOKEN)).toBe(ORG)
  })

  it("token errado, vazio, mais curto ou com caractere estranho: nada", () => {
    vi.stubEnv("ACERVO_PUBLICO", `${ORG}:${TOKEN}`)
    for (const t of [TOKEN.slice(0, -1) + "x", "", null, undefined, TOKEN.slice(0, 24), TOKEN + "a", "../" + TOKEN]) {
      expect(empresaDoTokenPublico(t)).toBeNull()
    }
  })

  it("sem a variável, ou com token curto demais nela, o link não existe", () => {
    vi.stubEnv("ACERVO_PUBLICO", "")
    expect(empresaDoTokenPublico(TOKEN)).toBeNull()
    vi.stubEnv("ACERVO_PUBLICO", `${ORG}:curto`)
    expect(empresaDoTokenPublico("curto")).toBeNull()
    vi.stubEnv("ACERVO_PUBLICO", `nao-e-id:${TOKEN}`)
    expect(empresaDoTokenPublico(TOKEN)).toBeNull()
  })

  it("a página /v/* sai do Google e não manda o token no Referer", async () => {
    const regras = await config.headers!()
    const v = regras.find((r) => r.source === "/v/:path*")!
    expect(v.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" })
    expect(v.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" })
    expect(SEM_INDEXAR).toContain("noindex")
  })
})

describe("rotas do link público", () => {
  it("token errado: página e API respondem 404, com noindex", async () => {
    vi.stubEnv("ACERVO_PUBLICO", `${ORG}:${TOKEN}`)
    vi.doMock("@/lib/limite-publico", () => ({ barrarTokenPublico: async () => null }))
    const { GET } = await import("@/app/api/publico/acervo/[token]/route")
    const { POST } = await import("@/app/api/publico/acervo/[token]/miniaturas/route")
    const req = (await import("next/server")).NextRequest
    const r = await GET(new req("http://x/api/publico/acervo/errado"), { params: Promise.resolve({ token: "errado-errado-errado-errado" }) })
    expect(r.status).toBe(404)
    expect(r.headers.get("X-Robots-Tag")).toContain("noindex")
    const m = await POST(new req("http://x", { method: "POST", body: JSON.stringify({ arquivos: ["aa11bb22cc33.jpg"] }) }), { params: Promise.resolve({ token: "errado-errado-errado-errado" }) })
    expect(m.status).toBe(404)
    const pagina = await import("@/app/v/[token]/page")
    await expect(pagina.default({ params: Promise.resolve({ token: "errado-errado-errado-errado" }) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/)
    expect(pagina.metadata.robots).toMatchObject({ index: false, follow: false })
  })

  it("token certo: a API devolve o endereço da lista", async () => {
    vi.stubEnv("ACERVO_PUBLICO", `${ORG}:${TOKEN}`)
    vi.stubEnv("ACERVO_PASTA_LOCAL", "/tmp/acervo-teste")
    vi.doMock("@/lib/limite-publico", () => ({ barrarTokenPublico: async () => null }))
    const { GET } = await import("@/app/api/publico/acervo/[token]/route")
    const req = (await import("next/server")).NextRequest
    const r = await GET(new req("http://x"), { params: Promise.resolve({ token: TOKEN }) })
    expect(r.status).toBe(200)
    expect((await r.json()).indiceUrl).toContain("/api/publico/acervo-local/indice.json")
    expect(r.headers.get("X-Robots-Tag")).toContain("noindex")
  })
})
