import { describe, expect, it } from "vitest"
import { filtroDeArea } from "@/lib/trava-de-area"

// A trava de área nunca esconde o que a própria pessoa pediu (16/12/2026: o
// Paulo, do Growth, não achava os vídeos que pediu ao Audiovisual).
describe("filtroDeArea", () => {
  const eu = "u-paulo"

  it("sem trava, vale o que a tela pediu", () => {
    expect(filtroDeArea(null, undefined, eu)).toBeNull()
    expect(filtroDeArea(null, "audiovisual", eu)).toEqual({ area: "audiovisual" })
  })

  it("com trava e sem área pedida, a área dela ou o que ela pediu", () => {
    expect(filtroDeArea("design", undefined, eu)).toEqual({ OR: [{ area: "design" }, { solicitanteId: eu }] })
  })

  it("pedindo a própria área, só ela, como antes", () => {
    expect(filtroDeArea("design", "design", eu)).toEqual({ area: "design" })
  })

  it("pedindo a outra área, só o que ela mesma pediu lá", () => {
    expect(filtroDeArea("design", "audiovisual", eu)).toEqual({ area: "audiovisual", solicitanteId: eu })
    expect(filtroDeArea("audiovisual", "design", eu)).toEqual({ area: "design", solicitanteId: eu })
  })
})
