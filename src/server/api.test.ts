import { describe, expect, it } from "vitest";
import { MAX_QUEUE } from "@/sim";
import { parseQueue } from "./api";

const road = (i: number) => ({ type: "build", building: "road", x: i % 50, y: Math.floor(i / 50) });

describe("parseQueue (fila da pausa)", () => {
  it("aceita fila vazia ou ausente", () => {
    expect(parseQueue(undefined)).toEqual({ commands: [], overflow: [] });
    expect(parseQueue([])).toEqual({ commands: [], overflow: [] });
  });

  it("não recusa a fila inteira acima do limite: o excedente volta como rejeitado", () => {
    const raw = Array.from({ length: MAX_QUEUE + 7 }, (_, i) => road(i));
    const q = parseQueue(raw)!;
    expect(q.commands).toHaveLength(MAX_QUEUE);
    expect(q.overflow).toHaveLength(7);
    expect(q.overflow[0].index).toBe(MAX_QUEUE);
    expect(q.overflow[0].error).toMatch(/Limite/);
  });

  it("recusa fila malformada", () => {
    expect(parseQueue("x")).toBeNull();
    expect(parseQueue([{ type: "build", building: "nao_existe", x: 0, y: 0 }])).toBeNull();
  });
});
