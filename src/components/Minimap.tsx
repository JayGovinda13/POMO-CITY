"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { BIOMES, BUILDINGS, ZONE_KINDS, ZONES, type CityState } from "@/sim";
import { useGame } from "@/store/game";
import { bus, type CameraView } from "@/game/bus";
import { MapIcon, Xmark } from "./icons";

const KEY = "pomo-city:minimap";

function shade(color: number, f: number) {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
}

/** Tile → vista (câmera girada em passos de 90°), igual à cena. */
const toView = (x: number, y: number, n: number, rot: number): [number, number] =>
  rot === 1 ? [n - y, x] : rot === 2 ? [n - x, n - y] : rot === 3 ? [y, n - x] : [x, y];
/** Vista → tile. */
const toWorld = (vx: number, vy: number, n: number, rot: number): [number, number] =>
  rot === 1 ? [vy, n - vx] : rot === 2 ? [n - vx, n - vy] : rot === 3 ? [n - vy, vx] : [vx, vy];

/** Cor de um tile no minimapa: vias e prédios por cima das zonas, que ficam por cima do terreno. */
function tileColors(city: CityState): Uint32Array {
  const W = city.width;
  const out = new Uint32Array(W * city.height);
  const grass = BIOMES[city.biome].grass;
  for (let i = 0; i < out.length; i++) {
    const t = city.terrain[i];
    if (t) out[i] = t === 2 ? 0x24457e : 0x3f6fb5;
    else {
      const e = city.elevation?.[i] ?? 0;
      out[i] = city.trees?.[i] ? shade(grass, 0.62 + e * 0.08) : shade(grass, 0.85 + e * 0.1);
    }
    const z = city.zoneType[i];
    if (z) out[i] = shade(ZONES[ZONE_KINDS[z - 1]].color, city.zoneLevel[i] ? 1 : 0.6);
  }
  for (const b of city.buildings) {
    const i = b.y * W + b.x;
    if (b.type === "road" || b.type === "onramp" || b.type === "tunnel") out[i] = 0x9a9aa6;
    else if (b.type === "highway") out[i] = 0xd8d4c4;
    else if (b.type === "rail") out[i] = 0x8a6a4a;
    else if (b.type === "cityhall" || b.type === "cityhall_wing") out[i] = 0xfff2b0;
    else out[i] = shade(BUILDINGS[b.type === "part" ? (city.buildings.find((o) => o.id === b.of)?.type ?? "warehouse") : b.type].color, 1.25);
  }
  return out;
}

/**
 * Minimapa: a cidade inteira vista de cima, na mesma rotação da câmera, com o retângulo do que está
 * na tela. Tocar ou arrastar nele leva a câmera até lá; o botão da casa volta para a prefeitura.
 */
export function Minimap() {
  const city = useGame((s) => s.city);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<CameraView | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    // Padrão: aberto no computador, fechado no celular (a tela já é pequena).
    setOpen(saved ? saved === "1" : window.innerWidth >= 640);
    const off = bus.on("camera:view", setView);
    return () => {
      off();
    };
  }, []);

  const toggle = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {}
  };

  const rot = view?.rot ?? 0;
  const N = city?.width ?? 0;

  // Redesenha quando a cidade muda ou a câmera gira (só o retângulo acompanha o arrasto).
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !city || !open) return;
    const id = requestAnimationFrame(() => {
      const colors = tileColors(city);
      const w = 2 * N;
      const h = N;
      const img = ctx.createImageData(w, h);
      const n = N - 1;
      for (let py = 0; py < h; py++)
        for (let px = 0; px < w; px++) {
          // Pixel → vista: mx = vx − vy + n, my = (vx + vy) / 2.
          const a = px + 0.5 - n;
          const s = 2 * (py + 0.5);
          const vx = Math.round((a + s) / 2);
          const vy = Math.round((s - a) / 2);
          if (vx < 0 || vy < 0 || vx > n || vy > n) continue;
          const [x, y] = toWorld(vx, vy, n, rot);
          const c = colors[y * city.width + x];
          const o = (py * w + px) * 4;
          img.data[o] = (c >> 16) & 255;
          img.data[o + 1] = (c >> 8) & 255;
          img.data[o + 2] = c & 255;
          img.data[o + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [city, rot, N, open]);

  if (!city || open === null) return null;

  if (!open)
    return (
      <button type="button" className="retro-button pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+9rem)] right-1 p-1 text-base sm:bottom-2 sm:right-2" title="Mostrar o minimapa" aria-label="Mostrar o minimapa" onClick={() => toggle(true)}>
        <MapIcon />
      </button>
    );

  // Mundo (px da cena) → minimapa (px do canvas): mx = sx / 16 + n, my = sy / 16.
  const n = N - 1;
  const goto = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * 2 * N;
    const my = ((e.clientY - r.top) / r.height) * N;
    bus.emit("camera:goto", { sx: (mx - n) * 16, sy: my * 16 });
  };
  const home = () => {
    const hall = city.buildings.find((b) => b.type === "cityhall");
    const [vx, vy] = toView(hall?.x ?? N / 2, hall?.y ?? N / 2, n, rot);
    bus.emit("camera:goto", { sx: (vx - vy) * 16, sy: (vx + vy) * 8 });
  };
  const pct = (v: number, of: number) => `${Math.max(0, Math.min(100, (v / of) * 100))}%`;

  return (
    <div className="retro-panel pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+9rem)] right-1 select-none sm:bottom-2 sm:right-2">
      <div className="flex items-center gap-1 px-1 text-[10px] text-zinc-300">
        <span className="flex-1">Mapa</span>
        <button type="button" title="Voltar para a prefeitura" aria-label="Voltar para a prefeitura" onClick={home}>
          ⌂
        </button>
        <button type="button" title="Esconder o minimapa" aria-label="Esconder o minimapa" onClick={() => toggle(false)}>
          <Xmark />
        </button>
      </div>
      <div className="relative m-1 mt-0 h-[70px] w-[140px] overflow-hidden sm:h-[100px] sm:w-[200px]">
        <canvas
          ref={canvas}
          width={2 * N}
          height={N}
          className="h-full w-full cursor-pointer touch-none"
          style={{ imageRendering: "pixelated" }}
          aria-label="Minimapa da cidade: toque para levar a câmera até o ponto"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            goto(e);
          }}
          onPointerMove={(e) => dragging.current && goto(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        />
        {view && (
          <div
            className="pointer-events-none absolute border border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
            style={{
              left: pct(view.x0 / 16 + n, 2 * N),
              top: pct(view.y0 / 16, N),
              right: `calc(100% - ${pct(view.x1 / 16 + n, 2 * N)})`,
              bottom: `calc(100% - ${pct(view.y1 / 16, N)})`,
            }}
          />
        )}
      </div>
    </div>
  );
}
