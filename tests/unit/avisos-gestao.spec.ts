import { describe, expect, it } from "vitest"
import { gestaoAvisadaNaHora, recebeSemanalDaArea } from "@/lib/avisos-gestao"

describe("avisos à gestão, enxutos (26/11/2026)", () => {
  it("resumo semanal vai só a quem é da área; sem área, recebe os dois", () => {
    expect(recebeSemanalDaArea(["audiovisual"], "audiovisual")).toBe(true)
    expect(recebeSemanalDaArea(["audiovisual"], "design")).toBe(false)
    expect(recebeSemanalDaArea(["growth"], "design")).toBe(true)
    expect(recebeSemanalDaArea(["growth"], "audiovisual")).toBe(false)
    expect(recebeSemanalDaArea(["audiovisual", "growth"], "design")).toBe(true)
    expect(recebeSemanalDaArea(["eventos"], "audiovisual")).toBe(false)
    expect(recebeSemanalDaArea([], "audiovisual")).toBe(true)
    expect(recebeSemanalDaArea(undefined, "design")).toBe(true)
  })
  it("na hora, só o que trava o card", () => {
    expect(gestaoAvisadaNaHora("videomaker_recusou")).toBe(true)
    expect(gestaoAvisadaNaHora("impedimento")).toBe(true)
    expect(gestaoAvisadaNaHora("revisao_pendente", null)).toBe(true)
    expect(gestaoAvisadaNaHora("revisao_pendente", "https://x")).toBe(false)
    expect(gestaoAvisadaNaHora("aprovado")).toBe(false)
    expect(gestaoAvisadaNaHora("editando")).toBe(false)
  })
})
