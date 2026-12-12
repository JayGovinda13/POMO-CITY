import { describe, expect, it } from "vitest";
import { applyCommand, applyCommands, createCity, type CityState, type Command } from "@/sim";

/** Referência: um comando por vez, cada um sobre uma cópia nova (o comportamento antigo). */
function oneByOne(s: CityState, cmds: Command[]) {
  let state = s;
  const rejected: number[] = [];
  cmds.forEach((c, i) => {
    const r = applyCommand(state, c);
    if (r.ok) state = r.state;
    else rejected.push(i);
  });
  return { state, rejected };
}

describe("applyCommands em lote (uma cópia para a fila inteira)", () => {
  it("dá o mesmo resultado que aplicar um por um, sem alterar o estado original", () => {
    const s = createCity(7, Date.UTC(2026, 0, 1));
    const hall = s.buildings.find((b) => b.type === "cityhall")!;
    const cmds: Command[] = [];
    for (let i = 1; i <= 8; i++) cmds.push({ type: "build", building: "road", x: hall.x + i - 1, y: hall.y + 1 });
    cmds.push({ type: "build", building: "road", x: hall.x, y: hall.y + 1 }); // repetida: rejeitada
    cmds.push({ type: "zone", zone: "R", dense: false, x0: hall.x, y0: hall.y + 2, x1: hall.x + 4, y1: hall.y + 3 });
    cmds.push({ type: "budget", taxes: { R: 10, C: 9, I: 9 } });
    const before = structuredClone(s);
    const batch = applyCommands(s, cmds);
    const ref = oneByOne(s, cmds);
    expect(batch.rejected.map((r) => r.index)).toEqual(ref.rejected);
    expect(batch.state).toEqual(ref.state);
    expect(s).toEqual(before);
  });

  it("fila toda rejeitada devolve o próprio estado", () => {
    const s = createCity(7, Date.UTC(2026, 0, 1));
    const r = applyCommands(s, [{ type: "build", building: "road", x: -5, y: -5 }]);
    expect(r.rejected).toHaveLength(1);
    expect(r.state).toBe(s);
  });
});
