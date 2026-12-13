import Phaser from "phaser";
import { BIOMES, BUILDINGS, ZONE_KINDS, ZONES, bigAreaError, buildingStatus, computePower, computeServices, computeTraffic, computeWater, footprintOf, footprintTiles, underConstruction, type Building, type BuildingType, type CityState } from "@/sim";
import { isAreaTool, useGame } from "@/store/game";
import { bus } from "./bus";
import { CityLife } from "./CityLife";

const TW = 32; // largura do tile isométrico
const TH = 16; // altura do tile isométrico
// 0,5 = visão geral do mapa 100×100 (os demais são inteiros: pixel art nítido).
const ZOOMS = [0.5, 1, 2, 3, 4];
const V = Phaser.Math.Vector2;

/** Pixels por nível de altitude (Fase 9). */
const EH = 8;
/** Altitude do mapa atual (definida a cada redesenho); iso() já devolve o tile na altura certa. */
let ELEV: { w: number; h: number; e: number[] } | null = null;
const elevAt = (x: number, y: number) => {
  if (!ELEV) return 0;
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= ELEV.w || yi >= ELEV.h) return 0;
  return ELEV.e[yi * ELEV.w + xi] ?? 0;
};
const setElevation = (city: CityState) => {
  SIZE = city.width;
  ELEV = city.elevation?.length ? { w: city.width, h: city.height, e: city.elevation } : null;
};
/** Giro da câmera em passos de 90° (0–3) e o lado do mapa (quadrado). */
let ROT = 0;
let SIZE = 0;
/** Mapa → vista: as coordenadas do tile como a câmera girada as vê. */
const toView = (x: number, y: number): [number, number] => {
  const n = SIZE - 1;
  return ROT === 1 ? [n - y, x] : ROT === 2 ? [n - x, n - y] : ROT === 3 ? [y, n - x] : [x, y];
};
/** Vista → mapa (inversa de toView). */
const toWorld = (vx: number, vy: number): [number, number] => {
  const n = SIZE - 1;
  return ROT === 1 ? [vy, n - vx] : ROT === 2 ? [n - vx, n - vy] : ROT === 3 ? [n - vy, vx] : [vx, vy];
};
/** Um passo na vista (ex.: +1 em x = "baixo-direita" na tela) → passo no mapa. */
const viewStep = (dvx: number, dvy: number): [number, number] =>
  ROT === 1 ? [dvy, -dvx] : ROT === 2 ? [-dvx, -dvy] : ROT === 3 ? [-dvy, dvx] : [dvx, dvy];
const iso = (x: number, y: number) => {
  const [vx, vy] = toView(x, y);
  return { sx: ((vx - vy) * TW) / 2, sy: ((vx + vy) * TH) / 2 - elevAt(x, y) * EH };
};

function shade(color: number, f: number) {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
}

type Tile = { x: number; y: number };

/** Tiles de uma linha na grade (Bresenham), de `a` até `b`, inclusive. */
function gridLine(a: Tile, b: Tile): Tile[] {
  const out: Tile[] = [];
  let { x, y } = a;
  const dx = Math.abs(b.x - x);
  const dy = -Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1;
  const sy = y < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push({ x, y });
    if (x === b.x && y === b.y) return out;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Hash determinístico por tile (variações de terreno e decoração). */
function tileHash(seed: number, x: number, y: number) {
  let h = (seed ^ Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

/** Um sprite que um tile precisa: textura (folha "city" ou textura própria), posição e aparência. */
type SpriteOp = {
  tex?: string;
  frame?: string;
  x: number;
  y: number;
  ox?: number;
  oy?: number;
  alpha?: number;
  tint?: number;
  crop?: [number, number, number, number];
  depth: number;
  /** Água animada (quadro inicial e velocidade). */
  wave?: { k: number; slow: boolean };
  /** Espuma que vai e volta na areia. */
  foam?: { dx: number; dy: number; ph: number };
  /** Copa de árvore que balança com o vento. */
  sway?: { ph: number };
};

/** Sombra projetada: centro do tile na tela, altura do que a projeta e escala da base. */
type Shadow = [number, number, number, number];

/** Resumo da cidade num redesenho: camadas por tile e o "visual" de cada construção. */
type MapSnapshot = { key: string; layers: Float64Array[]; looks: Map<number, string> };

/** Vias que viram rampa ao subir um degrau. */
const RAMPS = new Set(["road", "highway", "rail"]);

/** Dois sprites iguais na tela? (comparação campo a campo, sem criar strings: roda para cada tile.) */
const sameOp = (a: SpriteOp, b: SpriteOp) =>
  a.frame === b.frame &&
  a.tex === b.tex &&
  a.x === b.x &&
  a.y === b.y &&
  a.depth === b.depth &&
  a.alpha === b.alpha &&
  a.tint === b.tint &&
  a.ox === b.ox &&
  a.oy === b.oy &&
  (a.crop === b.crop || (!!a.crop && !!b.crop && a.crop[0] === b.crop[0] && a.crop[1] === b.crop[1] && a.crop[2] === b.crop[2] && a.crop[3] === b.crop[3])) &&
  a.wave?.k === b.wave?.k &&
  a.wave?.slow === b.wave?.slow &&
  a.foam?.ph === b.foam?.ph &&
  a.sway?.ph === b.sway?.ph;

/** Motor gráfico: apenas renderiza o estado do Zustand e traduz o mouse em tiles/áreas. */
/** Intervalo mínimo entre redesenhos do mapa enquanto o jogador arrasta (pinta) uma obra. */
const REDRAW_WHILE_PAINTING_MS = 120;

export class CityScene extends Phaser.Scene {
  private terrainG!: Phaser.GameObjects.Graphics;
  private buildG!: Phaser.GameObjects.Graphics;
  private overlayG!: Phaser.GameObjects.Graphics;
  private hoverG!: Phaser.GameObjects.Graphics;
  /** Camadas da renderização por sprites. */
  private lotG!: Phaser.GameObjects.Graphics;
  private flatLayer!: Phaser.GameObjects.Layer;
  // Animações de ambiente (sempre ligadas): ondas, espuma na praia e vento nas árvores.
  // Conjuntos (e não listas): o redesenho incremental tira e põe só os sprites dos tiles que mudaram.
  private waves = new Set<{ img: Phaser.GameObjects.Image; k: number; slow: boolean }>();
  private foams = new Set<{ img: Phaser.GameObjects.Image; x: number; y: number; dx: number; dy: number; ph: number; d: number }>();
  private swaying = new Set<{ img: Phaser.GameObjects.Image; x: number; ph: number; wx: number; off: number }>();
  private waveStep = -1;
  private spriteLayer!: Phaser.GameObjects.Layer;
  private fxG!: Phaser.GameObjects.Graphics;
  private zoomIdx = 2;
  private lastTerrainKey = "";
  private hover: Tile | null = null;
  private painting = false;
  /** Início de um toque/clique sem obra (ferramenta vazia ou Mover): vira seleção se não arrastar. */
  private tap: { x: number; y: number } | null = null;
  private painted = new Set<string>();
  private lastPainted: Tile | null = null;
  private areaFrom: Tile | null = null;
  private panFrom: { x: number; y: number; sx: number; sy: number } | null = null;
  private unsubscribe?: () => void;
  /** Carros, pedestres, trens e fumaça durante o foco. */
  private life?: CityLife;
  /** Passeio: zoom guardado para voltar quando a câmera é solta. */
  private touring = false;
  private tourInfo: string | null = null;
  private tourZoomIdx = 0;

  constructor() {
    super("city");
  }

  preload() {
    // Folha de sprites gerada com pxl (art/city.px.js → npm run art).
    this.load.atlas("city", "/sprites/city.png", "/sprites/city.json");
  }

  create() {
    // Ordem de desenho: terreno → lotes/estradas → construções → efeitos → overlays → cursor.
    this.terrainG = this.add.graphics().setDepth(1);
    this.lotG = this.add.graphics().setDepth(2);
    // A cena pode ser reiniciada (mesma instância): os sprites antigos foram destruídos com ela.
    this.tiles.clear();
    this.snapshot = null;
    this.waves.clear();
    this.foams.clear();
    this.swaying.clear();
    this.flatLayer = this.add.layer().setDepth(3);
    this.buildG = this.add.graphics().setDepth(4);
    this.spriteLayer = this.add.layer().setDepth(5);
    this.fxG = this.add.graphics().setDepth(6);
    this.overlayG = this.add.graphics().setDepth(7);
    this.hoverG = this.add.graphics().setDepth(8);
    this.life = new CityLife(this, iso);
    this.cameras.main.setBackgroundColor("#1b1f3a");
    // Celular: começa mais afastado (cabe mais cidade na tela pequena).
    if (this.scale.width < 640) this.zoomIdx = 1;
    this.cameras.main.setZoom(ZOOMS[this.zoomIdx]);
    // Dois dedos: pinça dá zoom (e não pinta nem move a ferramenta).
    this.input.addPointer(1);
    this.input.mouse?.disableContextMenu();

    const city = useGame.getState().city;
    if (city) this.centerOn(city);
    this.redraw();
    this.unsubscribe = useGame.subscribe((s, prev) => {
      if (s.city !== prev.city || s.overlay !== prev.overlay) {
        // Cidade nova (ou mapa novo, na fundação): a câmera volta para a prefeitura.
        if (s.city && (!prev.city || prev.city.seed !== s.city.seed || prev.city.width !== s.city.width || prev.city.regionId !== s.city.regionId)) {
          setElevation(s.city);
          this.centerOn(s.city);
        }
        // O redesenho do mapa inteiro é caro: fica para o próximo quadro (ver update), assim
        // vários comandos no mesmo gesto (ex.: estrada arrastada rápido) custam um redesenho só.
        this.dirty = true;
      } else if (s.tool !== prev.tool || s.phase !== prev.phase) {
        // Ferramenta e fase só mudam a prévia do cursor: não precisa redesenhar a cidade.
        this.drawHover();
      }
    });
    // A tela mudou de tamanho (girar o celular, barra do navegador): o centro da vista continua o mesmo.
    let last = { w: this.scale.width, h: this.scale.height };
    const onResize = (size: Phaser.Structs.Size) => {
      const cam = this.cameras.main;
      cam.scrollX -= (size.width - last.w) / 2;
      cam.scrollY -= (size.height - last.h) / 2;
      last = { w: size.width, h: size.height };
    };
    this.scale.on("resize", onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off("resize", onResize));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());

    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      this.releaseTour();
      const picker = useGame.getState().tool;
      if ((picker === null || picker === "pan") && !p.rightButtonDown() && !p.middleButtonDown()) {
        const cam = this.cameras.main;
        const w = cam.getWorldPoint(p.x, p.y);
        const who = this.life?.personAt(w.x, w.y, 9 / cam.zoom);
        if (who != null) {
          bus.emit("person:click", who);
          return;
        }
      }
      if ((picker === null || picker === "pan") && !p.rightButtonDown() && !p.middleButtonDown()) this.tap = { x: p.x, y: p.y };
      if (p.rightButtonDown() || p.middleButtonDown() || useGame.getState().tool === "pan") {
        const cam = this.cameras.main;
        this.panFrom = { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY };
        return;
      }
      if (isAreaTool(useGame.getState().tool)) {
        this.areaFrom = this.tileAt(p);
        this.drawHover();
        return;
      }
      this.painting = true;
      this.painted.clear();
      this.lastPainted = null;
      this.paintAt(p);
    });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (this.pinch()) return;
      if (this.panFrom) {
        const cam = this.cameras.main;
        cam.scrollX = this.panFrom.sx - (p.x - this.panFrom.x) / cam.zoom;
        cam.scrollY = this.panFrom.sy - (p.y - this.panFrom.y) / cam.zoom;
        return;
      }
      const t = this.tileAt(p);
      if (t?.x !== this.hover?.x || t?.y !== this.hover?.y) {
        this.hover = t;
        bus.emit("tile:hover", t);
        this.drawHover();
      }
      if (this.painting) this.paintAt(p);
    });
    const stop = (p?: Phaser.Input.Pointer) => {
      // Toque curto (sem arrastar) com a ferramenta vazia ou Mover: seleciona o tile.
      if (this.tap && p && Math.hypot(p.x - this.tap.x, p.y - this.tap.y) < 6) {
        const t = this.tileAt(p);
        if (t) bus.emit("tile:select", t);
      }
      this.tap = null;
      if (this.areaFrom && this.hover) {
        bus.emit("area:select", { x0: this.areaFrom.x, y0: this.areaFrom.y, x1: this.hover.x, y1: this.hover.y });
      }
      this.areaFrom = null;
      this.painting = false;
      this.panFrom = null;
      this.drawHover();
    };
    const offRotate = bus.on("camera:rotate", (dir) => this.rotate(dir));
    this.events.once("shutdown", offRotate);
    this.events.once("destroy", offRotate);
    // Minimapa: leva a câmera até o ponto tocado.
    const offGoto = bus.on("camera:goto", ({ sx, sy }) => {
      this.releaseTour();
      this.cameras.main.centerOn(sx, sy);
    });
    this.events.once("shutdown", offGoto);
    this.events.once("destroy", offGoto);
    this.input.on("pointerup", stop);
    this.input.on("pointerupoutside", stop);
    this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.releaseTour();
      this.zoomIdx = Phaser.Math.Clamp(this.zoomIdx + (dy > 0 ? -1 : 1), 0, ZOOMS.length - 1);
      this.cameras.main.setZoom(ZOOMS[this.zoomIdx]); // zoom inteiro mantém o pixel art nítido
    });
    // Câmera só pelo mouse (sem teclado): arrastar com o botão direito/do meio ou com a ferramenta Mover.
  }

  /** Quadro a quadro: a cidade só se mexe durante o foco (e não na visão subterrânea). */
  update(time: number, delta: number) {
    // Arrastando uma obra, redesenha no máximo a cada REDRAW_WHILE_PAINTING_MS; ao soltar, na hora.
    if (this.dirty && (!this.painting || time - this.lastRedraw >= REDRAW_WHILE_PAINTING_MS)) {
      this.dirty = false;
      this.lastRedraw = time;
      this.redraw();
    }
    this.tour(delta);
    this.cull();
    this.ambient(time);
    const s = useGame.getState();
    const active = s.phase === "focus" && !!s.city && s.overlay !== "water";
    this.life?.update(delta, active);
  }

  /**
   * Passeio: durante o foco a câmera acompanha um carro ou pedestre (zoom de rua) e solta quando o foco
   * acaba, o jogador desliga ou toca no mapa.
   */
  private tour(delta: number) {
    const s = useGame.getState();
    const want = s.phase === "focus" && s.tour !== "off" && !!s.city && s.overlay !== "water";
    const cam = this.cameras.main;
    if (!want) {
      if (this.touring) {
        this.touring = false;
        this.tourInfo = null;
        bus.emit("tour:info", null);
        this.life?.setFollow(null);
        this.zoomIdx = this.tourZoomIdx;
        cam.setZoom(ZOOMS[this.zoomIdx]);
      }
      return;
    }
    if (!this.touring) {
      this.touring = true;
      this.tourZoomIdx = this.zoomIdx;
      this.zoomIdx = this.scale.width < 640 ? 3 : 4;
      cam.setZoom(ZOOMS[this.zoomIdx]);
    }
    this.life?.setFollow(s.tour === "off" ? null : s.tour);
    const info = this.life?.followInfo() ?? null;
    if (info !== this.tourInfo) {
      this.tourInfo = info;
      bus.emit("tour:info", info);
    }
    const p = this.life?.followPos;
    if (!p) return;
    // Suaviza: a câmera persegue o alvo (sem trancos nas curvas).
    const k = 1 - Math.exp(-Math.min(0.1, delta / 1000) * 5);
    const cx = cam.scrollX + cam.width / 2;
    const cy = cam.scrollY + cam.height / 2;
    cam.centerOn(cx + (p.sx - cx) * k, cy + (p.sy - cy) * k);
  }

  /** O jogador pegou a câmera (arrastou, deu zoom ou tocou): solta o passeio. */
  private releaseTour() {
    const s = useGame.getState();
    if (this.touring && s.tour !== "off") s.setTour("off");
  }

  private cullKey = "";
  /** A cidade mudou e o mapa precisa ser redesenhado no próximo quadro. */
  private dirty = false;
  private lastRedraw = 0;
  /**
   * Mapa grande (100×100 = mais de 10 mil sprites): só o que está na tela é desenhado. Refaz a conta
   * quando a câmera se move, aproxima ou a cidade é redesenhada.
   */
  private cull() {
    const cam = this.cameras.main;
    const key = `${Math.round(cam.scrollX / 32)},${Math.round(cam.scrollY / 32)},${cam.zoom},${cam.width},${cam.height}`;
    if (key === this.cullKey) return;
    this.cullKey = key;
    // Área visível calculada aqui (cam.worldView só é atualizada na renderização, um quadro depois).
    const cx = cam.scrollX + cam.width / 2;
    const cy = cam.scrollY + cam.height / 2;
    const hw = cam.width / 2 / cam.zoom;
    const hh = cam.height / 2 / cam.zoom;
    const pad = 96; // folga para prédios altos e para o passo de 32 px da chave
    const x0 = cx - hw - pad, x1 = cx + hw + pad, y0 = cy - hh - pad, y1 = cy + hh + pad + 64;
    bus.emit("camera:view", { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh, rot: ROT });
    for (const layer of [this.flatLayer, this.spriteLayer]) {
      for (const o of layer.list) {
        if (!(o instanceof Phaser.GameObjects.Image)) continue;
        o.visible = o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1;
      }
    }
  }

  /** Ambiente vivo: o mar ondula, a espuma vai e volta na areia e o vento passa pelas árvores. */
  private ambient(time: number) {
    const step = Math.floor(time / 420);
    if (step !== this.waveStep) {
      this.waveStep = step;
      for (const w of this.waves) w.img.setFrame(`water_${((w.slow ? step >> 1 : step) + w.k) & 3}`);
    }
    for (const f of this.foams) {
      const d = Math.round((1 + Math.sin(time / 850 + f.ph)) * 1.5); // 0..3 px mar adentro
      if (d === f.d) continue;
      f.d = d;
      f.img.setPosition(f.x + f.dx * d, f.y + (f.dy * d) / 2).setAlpha(0.95 - d * 0.22);
    }
    for (const t of this.swaying) {
      // Rajadas atravessando o mapa da esquerda para a direita, com uma brisa de fundo.
      const wind = Math.sin(time * 0.0026 - t.wx * 0.016) + 0.45 * Math.sin(time * 0.0011 + t.ph);
      const off = wind > 0.75 ? 1 : wind < -0.95 ? -1 : 0;
      if (off === t.off) continue;
      t.off = off;
      t.img.x = t.x + off;
    }
  }

  private pinchStart: number | null = null;
  /** Pinça com dois dedos: aproxima/afasta em degraus inteiros (pixel art nítido). */
  private pinch(): boolean {
    const a = this.input.pointer1;
    const b = this.input.pointer2;
    if (!a?.isDown || !b?.isDown) {
      this.pinchStart = null;
      return false;
    }
    // Pinça cancela pintura/arrasto em andamento.
    this.painting = false;
    this.areaFrom = null;
    this.panFrom = null;
    const d = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
    if (this.pinchStart === null) this.pinchStart = d;
    const ratio = d / this.pinchStart;
    if (ratio > 1.35 || ratio < 0.74) {
      this.zoomIdx = Phaser.Math.Clamp(this.zoomIdx + (ratio > 1 ? 1 : -1), 0, ZOOMS.length - 1);
      this.cameras.main.setZoom(ZOOMS[this.zoomIdx]);
      this.pinchStart = d;
    }
    return true;
  }

  /** Gira a câmera 90° mantendo no centro o mesmo ponto do mapa. */
  private rotate(dir: number) {
    const city = useGame.getState().city;
    if (!city) return;
    setElevation(city);
    const cam = this.cameras.main;
    const mid = cam.getWorldPoint(cam.width / 2, cam.height / 2);
    const fx = (mid.x / (TW / 2) + mid.y / (TH / 2)) / 2;
    const fy = (mid.y / (TH / 2) - mid.x / (TW / 2)) / 2;
    const [wx, wy] = toWorld(fx, fy);
    ROT = (ROT + dir + 4) % 4;
    const [vx, vy] = toView(wx, wy);
    cam.centerOn(((vx - vy) * TW) / 2, ((vx + vy) * TH) / 2);
    this.hover = null;
    this.redraw();
  }

  private centerOn(city: CityState) {
    const hall = city.buildings.find((b) => b.type === "cityhall");
    const { sx, sy } = hall ? iso(hall.x, hall.y) : iso(city.width / 2, city.height / 2);
    this.cameras.main.centerOn(sx, sy);
  }

  private tileAt(p: Phaser.Input.Pointer): Tile | null {
    const city = useGame.getState().city;
    if (!city) return null;
    setElevation(city);
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    const pick = (k: number) => {
      const wy = w.y + k * EH;
      const fx = (w.x / (TW / 2) + wy / (TH / 2)) / 2;
      const fy = (wy / (TH / 2) - w.x / (TW / 2)) / 2;
      const [x, y] = toWorld(Math.floor(fx + 0.5), Math.floor(fy + 0.5));
      return { x, y };
    };
    let best = pick(0);
    let bestDepth = -Infinity;
    for (let k = 0; k <= 3; k++) {
      const c = pick(k);
      if (c.x < 0 || c.y < 0 || c.x >= city.width || c.y >= city.height) continue;
      if (elevAt(c.x, c.y) !== k) continue;
      const v = toView(c.x, c.y);
      const depth = v[0] + v[1] + k * 0.01;
      if (depth > bestDepth) {
        bestDepth = depth;
        best = c;
      }
    }
    const { x, y } = best;
    if (x < 0 || y < 0 || x >= city.width || y >= city.height) return null;
    return { x, y };
  }

  private paintAt(p: Phaser.Input.Pointer) {
    const t = this.tileAt(p);
    if (!t) return;
    // Estrada, linha e demolição podem ser "pintadas" arrastando; o resto é um clique.
    const tool = useGame.getState().tool;
    const paintable =
      tool === "road" || tool === "highway" || tool === "rail" || tool === "wire" || tool === "pipe" || tool === "demolish" || !!tool?.startsWith("terra-");
    if (this.painted.size > 0 && !paintable) return;
    // Mouse rápido pula tiles entre dois eventos: preenche o caminho (Bresenham na grade),
    // para uma estrada arrastada nunca ficar com buracos.
    const from = this.lastPainted && paintable ? this.lastPainted : t;
    for (const step of gridLine(from, t)) {
      const k = `${step.x},${step.y}`;
      if (this.painted.has(k)) continue;
      this.painted.add(k);
      bus.emit("tile:click", step);
    }
    this.lastPainted = t;
  }

  private diamond(g: Phaser.GameObjects.Graphics, sx: number, sy: number, s = 1, lift = 0) {
    const w = (TW / 2) * s;
    const h = (TH / 2) * s;
    g.fillPoints([new V(sx, sy - h - lift), new V(sx + w, sy - lift), new V(sx, sy + h - lift), new V(sx - w, sy - lift)], true);
  }

  private diamondOutline(g: Phaser.GameObjects.Graphics, sx: number, sy: number, s = 1) {
    const w = (TW / 2) * s;
    const h = (TH / 2) * s;
    g.strokePoints([new V(sx, sy - h), new V(sx + w, sy), new V(sx, sy + h), new V(sx - w, sy)], true);
  }

  private box(g: Phaser.GameObjects.Graphics, sx: number, sy: number, color: number, height: number, alpha: number, s = 0.78) {
    const w = (TW / 2) * s;
    const h = (TH / 2) * s;
    g.fillStyle(shade(color, 0.7), alpha);
    g.fillPoints([new V(sx - w, sy), new V(sx, sy + h), new V(sx, sy + h - height), new V(sx - w, sy - height)], true);
    g.fillStyle(shade(color, 0.5), alpha);
    g.fillPoints([new V(sx, sy + h), new V(sx + w, sy), new V(sx + w, sy - height), new V(sx, sy + h - height)], true);
    g.fillStyle(color, alpha);
    this.diamond(g, sx, sy, s, height);
  }

  /** Marcador de alerta acima de um objeto. */
  private alert(g: Phaser.GameObjects.Graphics, sx: number, top: number, color: number) {
    g.fillStyle(color, 1);
    g.fillRect(sx - 2, top - 12, 4, 6);
    g.fillRect(sx - 2, top - 4, 4, 2);
  }

  /** Desenha o estado atual: sprites da folha "city" (gerada com pxl) ou, sem ela, formas simples. */
  private redraw() {
    const { city } = useGame.getState();
    if (!city) return;
    setElevation(city);
    this.life?.rebuild(city);
    if (!this.textures.exists("city")) return this.redrawShapes();
    this.terrainG.clear();
    this.buildG.clear();
    this.redrawSprites(city);
    this.cullKey = "";
    this.drawOverlay(city);
    this.drawHover();
  }

  /** Palácio espelhado (câmera a 90°/270°), gerado uma vez a partir do sprite original. */
  private mirroredPalace(): string {
    const key = "cityhall_mirror";
    if (!this.textures.exists(key)) {
      const f = this.textures.getFrame("city", "cityhall");
      const canvas = this.textures.createCanvas(key, f.width, f.height)!;
      const ctx = canvas.getContext();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(f.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.width, f.height, 0, 0, f.width, f.height);
      canvas.refresh();
    }
    return key;
  }

  /** Quadros que existem na folha "city" (consultado milhares de vezes por redesenho). */
  private frameCache = new Map<string, string | null>();
  private frame(name: string) {
    let f = this.frameCache.get(name);
    if (f === undefined) {
      f = this.textures.get("city").has(name) ? name : null;
      this.frameCache.set(name, f);
    }
    return f;
  }

  /** Textura desenhada pixel a pixel (nítida como o resto da pixel art), gerada uma vez. */
  private pixelTex(key: string, w: number, h: number, draw: (px: (x: number, y: number, color: number, alpha?: number) => void) => void): string {
    if (this.textures.exists(key)) return key;
    const canvas = this.textures.createCanvas(key, w, h)!;
    const ctx = canvas.getContext();
    draw((x, y, color, alpha = 1) => {
      ctx.fillStyle = `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;
      ctx.fillRect(x, y, 1, 1);
    });
    canvas.refresh();
    return key;
  }

  /** Textura de paredão (face de penhasco, rampa ou margem), gerada uma vez por combinação. */
  private cliffTex(side: "R" | "L", dh: number, kind: string, grass: number): string {
    const RAMP: Record<string, number> = { road: 0x4d4d57, highway: 0x7b796f, rail: 0xa9a37e };
    const base = kind === "water" ? 0x2f558f : RAMP[kind] ?? (kind === "sand" ? 0xcdb070 : 0x7a5a3a);
    const w = TW / 2;
    return this.pixelTex(`cliff:${side}:${dh}:${kind}:${kind === "soil" ? grass : 0}`, w, TH / 2 + dh + 1, (px) => {
      const face = shade(base, side === "R" ? 0.95 : 0.75);
      for (let x = 0; x < w; x++) {
        // Aresta de cima da face (meia inclinação do losango isométrico).
        const top = Math.floor(side === "R" ? (w - 1 - x) / 2 : x / 2);
        for (let y = 0; y <= dh; y++) px(x, top + y, face);
        if (kind === "road" || kind === "highway") {
          // Faixa central da rampa.
          if (x === w / 2) for (let y = 1; y <= dh; y++) px(x, top + y, kind === "road" ? 0xe8c94a : 0xf4f1e8);
        } else if (kind === "soil" || kind === "sand") {
          // Beirada de grama e estratos do solo.
          px(x, top + 1, kind === "sand" ? 0xf0dca8 : grass);
          for (let k = EH; k < dh; k += EH) px(x, top + k, shade(base, 0.6), 0.6);
        }
      }
    });
  }

  /** Lote vazio: losango tingido com a cor da zona (mais forte se denso) e contorno. */
  private lotTex(color: number, dense: boolean): string {
    return this.pixelTex(`lot:${color}:${dense ? 1 : 0}`, TW, TH, (px) => {
      // Losango isométrico 2:1 de 28×14 px (90% do tile), com contorno de 2 px por degrau.
      for (let r = 0; r < 14; r++) {
        const half = 2 * (r < 7 ? r + 1 : 14 - r);
        const y = 1 + r;
        for (let x = TW / 2 - half; x < TW / 2 + half; x++) {
          const edge = r === 0 || r === 13 || x < TW / 2 - half + 2 || x >= TW / 2 + half - 2;
          if (edge) px(x, y, shade(color, 0.6), 0.85);
          else px(x, y, color, dense ? 0.5 : 0.32);
        }
      }
    });
  }

  /** Pilares da ponte (via sobre a água). */
  private pillarTex(): string {
    return this.pixelTex("bridge_pillars", 18, 4, (px) => {
      for (let y = 0; y < 4; y++) for (const x of [0, 1, 16, 17]) px(x, y, 0x5a4a3a);
    });
  }

  /**
   * Desenho incremental. Cada tile descreve os sprites de que precisa (uma lista de "ops"); os sprites
   * só são recriados quando essa descrição muda. Para não recalcular 10 mil tiles a cada obra, o
   * redesenho compara a cidade com a do redesenho anterior e só revisita os tiles que mudaram e a
   * vizinhança deles (vias se ligam aos vizinhos, a areia e a espuma dependem do mar ao lado, os
   * paredões dependem da altura do vizinho). Girar a câmera ou trocar de mapa refaz tudo.
   * A ordem de desenho vem da profundidade (depth) de cada sprite, não da ordem de criação.
   */
  private redrawSprites(city: CityState) {
    const { serverState } = useGame.getState();
    const power = computePower(city);
    const status = buildingStatus(city, power.powered);
    const syncedMaxId = (serverState?.nextId ?? 1) - 1;
    const W = city.width;
    const buildingAt = new Map(city.buildings.map((b) => [b.y * W + b.x, b]));
    const byId = new Map(city.buildings.map((b) => [b.id, b]));
    const owner = (b: Building) => (b.type === "part" ? byId.get(b.of ?? -1) ?? b : b);
    const hall = city.buildings.find((b) => b.type === "cityhall");
    const palace = !!hall && city.buildings.filter((b) => b.type === "cityhall_wing" && b.y === hall.y && Math.abs(b.x - hall.x) === 1).length === 2;
    const animated = this.textures.get("city").has("water_3");

    // O que cada tile mostra, resumido: mudou o resumo, o tile (e a vizinhança) é revisitado.
    const look = (b: Building) => {
      const o = owner(b);
      const cond = o.condition ?? 100;
      return `${b.type}:${o.type}:${o.id}:${o.id > syncedMaxId ? 1 : 0}:${cond < 30 ? 0 : cond < 70 ? 1 : 2}:${o.damaged ? 1 : 0}:${underConstruction(o, city) ? 1 : 0}`;
    };
    const looks = new Map<number, string>();
    for (const [i, b] of buildingAt) looks.set(i, look(b));
    const N = W * city.height;
    const snap: MapSnapshot = {
      key: `${ROT}|${city.seed}|${W}|${city.height}|${city.biome}|${palace ? `${hall!.x},${hall!.y}` : ""}|${animated}`,
      layers: [city.terrain, city.elevation ?? [], city.zoneType, city.zoneLevel, city.zoneDensity, city.trees ?? [], city.wires].map((a) => {
        const src = a as ArrayLike<number | boolean>;
        const out = new Float64Array(N);
        for (let i = 0; i < src.length && i < N; i++) out[i] = +src[i];
        return out;
      }),
      looks,
    };
    const prev = this.snapshot;
    this.snapshot = snap;
    let todo: Iterable<number>;
    if (!prev || prev.key !== snap.key || this.tiles.size === 0) {
      // Mapa novo ou câmera girada: tudo muda de lugar.
      for (const entry of this.tiles.values()) this.dropTile(entry);
      this.tiles.clear();
      todo = Array.from({ length: N }, (_, i) => i);
    } else {
      const changed = new Set<number>();
      for (let l = 0; l < snap.layers.length; l++) {
        const a = snap.layers[l];
        const p = prev.layers[l];
        for (let i = 0; i < N; i++) if (a[i] !== p[i]) changed.add(i);
      }
      for (const [i, s] of looks) if (prev.looks.get(i) !== s) changed.add(i);
      for (const i of prev.looks.keys()) if (!looks.has(i)) changed.add(i);
      // Vizinhança de 2 tiles: ligações de via, paredões, areia da praia e a espuma do mar ao lado dela.
      const area = new Set<number>();
      for (const i of changed) {
        const x = i % W;
        const y = (i - x) / W;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < W && ny < city.height) area.add(ny * W + nx);
          }
      }
      todo = area;
    }

    const ctx = this.tileContext(city, buildingAt, owner, palace, hall, syncedMaxId, animated);
    let changedTiles = 0;
    for (const i of todo) {
      const x = i % W;
      const y = (i - x) / W;
      const { ops, flatCount, shadows } = this.tileOps(ctx, x, y);
      if (this.syncTile(i, ops, flatCount, shadows)) changedTiles++;
    }
    this.lastChangedTiles = changedTiles;
    if (changedTiles) this.waveStep = -1; // água nova entra no compasso das ondas já no próximo quadro

    // 2,5D: sombra projetada no chão (luz vindo de cima-esquerda), guardada por tile.
    const shadowG = this.buildG.clear();
    shadowG.fillStyle(0x0b0820, 0.28);
    for (const { shadows } of this.tiles.values()) {
      for (const [sx, sy, height, scale] of shadows) {
        const hw = (TW / 2) * scale;
        const hh = (TH / 2) * scale;
        const len = Math.min(26, Math.max(3, height * 0.55));
        shadowG.fillPoints(
          [new V(sx, sy - hh), new V(sx + hw, sy), new V(sx, sy + hh), new V(sx + len, sy + hh + len / 2), new V(sx + hw + len, sy + len / 2), new V(sx + len, sy - hh + len / 2)],
          true,
        );
      }
    }

    // Alertas de status (energia, estrada, trabalhadores, obra, dano): mudam pela cidade toda sem
    // mudar os sprites (ex.: uma usina nova), então são refeitos sempre, por construção.
    const fx = this.fxG.clear();
    this.lotG.clear();
    const frameH = (name: string) => this.textures.getFrame("city", name)?.height ?? TH;
    for (const b of city.buildings) {
      const def = BUILDINGS[b.type];
      if (b.type === "part" || def.linear || b.type === "onramp" || (palace && (b.type === "cityhall" || b.type === "cityhall_wing"))) continue;
      const tiles = footprintTiles(b);
      const front = tiles.reduce((best, t) => (iso(t.x, t.y).sy > iso(best.x, best.y).sy ? t : best), tiles[0]);
      const { sx, sy } = iso(front.x, front.y);
      const top = sy + TH / 2 + 1 - frameH(this.frame(b.type) ?? (footprintOf(b.type) > 1 ? "warehouse" : "farm"));
      const st = status.get(b.id);
      if (underConstruction(b, city)) this.alert(fx, sx, top, 0x8fb8e8);
      else if (b.damaged) this.alert(fx, sx, top, 0xb0b0b0);
      else if (st && !st.connected) this.alert(fx, sx, top, 0xe03030);
      else if (st && !st.powered) this.alert(fx, sx, top, 0xf5e04a);
      else if (st && st.efficiency < 1) this.alert(fx, sx, top, 0xf0a030);
    }
    for (let i = 0; i < N; i++) {
      const lvl = city.zoneLevel[i];
      if (!lvl || power.powered[i] || buildingAt.has(i) || !city.zoneType[i]) continue;
      const x = i % W;
      const y = (i - x) / W;
      const kind = ZONE_KINDS[city.zoneType[i] - 1];
      const name = this.frame(`zone_${kind}_${city.zoneDensity[i] === 1 ? "D" : "L"}${lvl}`) ?? `zone_${kind}_L1`;
      const { sx, sy } = iso(x, y);
      this.alert(fx, sx, sy + TH / 2 + 1 - frameH(name), 0xf5e04a);
    }

    // Cabos entre postes vizinhos (por cima das construções).
    fx.lineStyle(1, 0x1a1a1a, 0.85);
    for (let y = 0; y < city.height; y++)
      for (let x = 0; x < W; x++) {
        if (!city.wires[y * W + x]) continue;
        const a = iso(x, y);
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < W && ny < city.height && city.wires[ny * W + nx]) {
            const n = iso(nx, ny);
            fx.lineBetween(a.sx - 3, a.sy - 11, n.sx - 3, n.sy - 11);
            fx.lineBetween(a.sx + 3, a.sy - 11, n.sx + 3, n.sy - 11);
          }
        }
      }
  }

  /** Cidade do último redesenho, resumida (para achar o que mudou). */
  private snapshot: MapSnapshot | null = null;

  /** Funções auxiliares do desenho de um tile (dependem da cidade e da rotação atuais). */
  private tileContext(
    city: CityState,
    buildingAt: Map<number, Building>,
    owner: (b: Building) => Building,
    palace: boolean,
    hall: Building | undefined,
    syncedMaxId: number,
    animated: boolean,
  ) {
    const W = city.width;
    // Vias se ligam a vizinhos compatíveis: estrada ↔ estrada/acesso/estação; rodovia ↔ rodovia/acesso;
    // trilho ↔ trilho/estação.
    const LINKS: Record<string, string[]> = {
      road: ["road", "onramp", "bus_stop", "tunnel"],
      highway: ["highway", "onramp"],
      rail: ["rail", "train_station"],
    };
    const E = (x: number, y: number) => city.elevation?.[y * W + x] ?? 0;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < city.height;
    /** Vias se ligam se o desnível é vencível por rampa (≤ 1) ou se uma delas é túnel (Fase 9). */
    const linked = (type: string, x: number, y: number, nx: number, ny: number) => {
      if (!inside(nx, ny)) return false;
      const other = buildingAt.get(ny * W + nx)?.type ?? "";
      if (!LINKS[type]?.includes(other)) return false;
      return Math.abs(E(x, y) - E(nx, ny)) <= 1 || other === "tunnel";
    };
    // A máscara segue a vista (câmera girada): 1 = cima-esq., 2 = cima-dir., 4 = baixo-dir., 8 = baixo-esq.
    const VIEW_DIRS = [
      [1, ...viewStep(-1, 0)],
      [2, ...viewStep(0, -1)],
      [4, ...viewStep(1, 0)],
      [8, ...viewStep(0, 1)],
    ] as const;
    const linkMask = (type: string, x: number, y: number) =>
      VIEW_DIRS.reduce((m, [bit, dx, dy]) => m | (linked(type, x, y, x + dx, y + dy) ? bit : 0), 0);
    const isSea = (x: number, y: number) => inside(x, y) && city.terrain[y * W + x] === 2;
    // Vizinhos na máscara das arestas: 1 = x−1, 2 = y−1, 4 = x+1, 8 = y+1 (e para onde a aresta aponta na tela).
    const EDGES = [
      [1, ...viewStep(-1, 0), -1, -1],
      [2, ...viewStep(0, -1), 1, -1],
      [4, ...viewStep(1, 0), 1, 1],
      [8, ...viewStep(0, 1), -1, 1],
    ] as const;
    /** Faixa de areia: terra colada no mar e no máximo 1 degrau acima dele. */
    const isBeach = (x: number, y: number) =>
      animated && city.terrain[y * W + x] === 0 && E(x, y) <= 1 && EDGES.some(([, dx, dy]) => isSea(x + dx, y + dy));
    return {
      city, buildingAt, owner, palace, hall, syncedMaxId, animated, E, inside, linked, linkMask, isBeach, EDGES,
      front: [viewStep(1, 0), viewStep(0, 1)] as const,
      grass: BIOMES[city.biome].grass,
      // Profundidade: diagonais (x + y na vista) crescentes. No chão, cada diagonal tem 4 subcamadas
      // (terreno → espuma → paredões → vias e lotes): morros escondem o que há atrás.
      span: Math.max(W, city.height),
    };
  }

  /** Sprites (e sombras) de um tile. */
  private tileOps(c: ReturnType<CityScene["tileContext"]>, x: number, y: number) {
    const { city, buildingAt, E, EDGES, span } = c;
    const W = city.width;
    const [vx, vy] = toView(x, y);
    const d = vx + vy;
    const flatDepth = (sub: number) => ((d * 4 + sub) * span + vx) * 4;
    const spriteDepth = (k: number) => (d * span + vx) * 4 + k;
    const i = y * W + x;
    const { sx, sy } = iso(x, y);
    const flat: SpriteOp[] = [];
    const sprites: SpriteOp[] = [];
    const shadows: Shadow[] = [];
    const e = E(x, y);
    const t = city.terrain[i];
    const water = t !== 0;
    const b = buildingAt.get(i);
    const v = tileHash(city.seed, x, y) & 1;

    // 1) Terreno (e espuma do mar nas arestas que tocam a praia).
    const beach = !t && c.isBeach(x, y);
    const ground = (t ? this.frame(`water_${v}`) : this.frame(beach ? `beach_${v}` : `ground_${city.biome}_${v}`)) ?? "ground_plains_0";
    flat.push({ frame: ground, x: sx, y: sy, depth: flatDepth(0), tint: t === 2 ? 0x8ab0d8 : undefined, wave: t && c.animated ? { k: (x + y * 3 + v) & 3, slow: t !== 2 } : undefined });
    if (t === 2 && c.animated) {
      for (const [mask, dx, dy, ox, oy] of EDGES) {
        const nx = x + dx;
        const ny = y + dy;
        if (!c.inside(nx, ny) || !c.isBeach(nx, ny)) continue;
        flat.push({ frame: `foam_${mask}`, x: sx, y: sy, depth: flatDepth(1) + (mask & 3), foam: { dx: -ox, dy: -oy, ph: (x + y) * 0.7 } });
      }
    }

    // 2) Paredões: faces de frente até a altura do vizinho; na borda do mapa, até a base (maquete).
    const [fX, fY] = c.front;
    for (const [nx, ny, side] of [
      [x + fX[0], y + fX[1], "R"],
      [x + fY[0], y + fY[1], "L"],
    ] as const) {
      const edge = !c.inside(nx, ny);
      const en = edge ? -0.75 : E(nx, ny);
      if (e <= en) continue;
      const dh = (e - en) * EH;
      const other = edge ? undefined : buildingAt.get(ny * W + nx);
      const ramp = b && other && Math.abs(e - en) === 1 && RAMPS.has(b.type) && c.linked(b.type, x, y, nx, ny);
      const kind = water ? "water" : ramp ? b!.type : c.isBeach(x, y) ? "sand" : "soil";
      flat.push({ tex: this.cliffTex(side, dh, kind, c.grass), x: side === "R" ? sx : sx - TW / 2, y: sy, ox: 0, oy: 0, depth: flatDepth(2) + (side === "R" ? 0 : 1) });
    }
    if (b && water && BUILDINGS[b.type].linear) flat.push({ tex: this.pillarTex(), x: sx - 9, y: sy + 2, ox: 0, oy: 0, depth: flatDepth(2) + 2 });

    // 3) Vias, lotes, construções, árvores e postes.
    const zone = city.zoneType[i];
    const baseY = sy + TH / 2 + 1; // vértice inferior do tile + 1 px do contorno
    const unsynced = (id: number) => (id > c.syncedMaxId ? 0.75 : 1);
    const look = (o: Building, op: SpriteOp) => {
      if (underConstruction(o, city)) op.alpha = 0.5; // obra longa: translúcida até ficar pronta
      else if (o.damaged) op.tint = 0x6a5a5a; // danificada por desastre: escurecida até o reparo
      return op;
    };
    if (b && (BUILDINGS[b.type].linear || b.type === "onramp")) {
      const frame = b.type === "onramp" ? "onramp" : `${b.type}_${c.linkMask(b.type, x, y)}`;
      // Estrada sem verba: desgaste (marrom) e danificada (avermelhada, sem conexão). Ponte: tabuleiro claro.
      const cond = b.condition ?? 100;
      const tint = water ? 0xd8d0c0 : cond < 30 ? 0xb05a40 : cond < 70 ? 0xc8a888 : undefined;
      flat.push({ frame: this.frame(frame) ?? "road_0", x: sx, y: sy, depth: flatDepth(3), alpha: unsynced(b.id), tint });
    } else if (b && c.palace && (b.type === "cityhall" || b.type === "cityhall_wing")) {
      // Palácio de 3 tiles: um sprite só, fatiado por tile para respeitar a ordem de profundidade.
      const hall = c.hall!;
      const p = iso(hall.x, hall.y);
      const flip = ROT === 1 || ROT === 3;
      const f = this.textures.getFrame("city", "cityhall");
      const w = f.width;
      // Posição da fatia na vista: −1 = ala de trás, 0 = centro, 1 = ala da frente. Com a câmera
      // de lado (90°/270°) o palácio corre no outro eixo: o sprite é espelhado.
      const k = (b.x - hall.x) * (ROT === 0 || ROT === 1 ? 1 : -1);
      const part = flip ? -k : k;
      const crop: [number, number, number, number] = part < 0 ? [0, 0, w / 2 - 8, f.height] : part === 0 ? [w / 2 - 8, 0, 16, f.height] : [w / 2 + 8, 0, w / 2 - 8, f.height];
      sprites.push(flip ? { tex: this.mirroredPalace(), x: p.sx, y: p.sy + TH + 1, oy: 1, crop, depth: spriteDepth(0) } : { frame: "cityhall", x: p.sx, y: p.sy + TH + 1, oy: 1, crop, depth: spriteDepth(0) });
      shadows.push([sx, sy, k === 0 ? 20 : 14, 0.85]);
    } else if (b && (b.type === "part" || footprintOf(b.type) > 1)) {
      // Construção grande: um sprite só, desenhado no tile da frente (o de maior profundidade na vista).
      const o = c.owner(b);
      const tiles = footprintTiles(o);
      const front = tiles.reduce((best, t) => (iso(t.x, t.y).sy > iso(best.x, best.y).sy ? t : best), tiles[0]);
      if (front.x === x && front.y === y) {
        const n = footprintOf(o.type);
        const name = this.frame(o.type) ?? "warehouse";
        const h = this.textures.getFrame("city", name).height;
        sprites.push(look(o, { frame: name, x: sx, y: baseY, oy: 1, alpha: unsynced(o.id), depth: spriteDepth(0) }));
        for (const t of tiles) {
          const p = iso(t.x, t.y);
          shadows.push([p.sx, p.sy, Math.min(14, Math.max(6, h - TH * n)), 0.85]);
        }
      }
    } else if (b) {
      const name = this.frame(b.type) ?? "farm";
      const h = this.textures.getFrame("city", name).height;
      sprites.push(look(b, { frame: name, x: sx, y: baseY, oy: 1, alpha: unsynced(b.id), depth: spriteDepth(0) }));
      shadows.push([sx, sy, h - TH, 0.85]);
    } else if (zone) {
      const kind = ZONE_KINDS[zone - 1];
      const lvl = city.zoneLevel[i];
      const dense = city.zoneDensity[i] === 1;
      if (lvl === 0) {
        flat.push({ tex: this.lotTex(ZONES[kind].color, dense), x: sx, y: sy, depth: flatDepth(3) });
      } else {
        const name = this.frame(`zone_${kind}_${dense ? "D" : "L"}${lvl}`) ?? `zone_${kind}_L1`;
        sprites.push({ frame: name, x: sx, y: baseY, oy: 1, depth: spriteDepth(0) });
        shadows.push([sx, sy, this.textures.getFrame("city", name).height - TH, 0.85]);
      }
    }
    // Árvores (Fase 9): camada real; somem quando o tile é ocupado.
    if (!b && city.trees?.[i] && !city.zoneLevel[i] && !city.wires[i] && !water) {
      const name = this.frame(`decor_${city.biome}_${tileHash(city.seed ^ 0x9e37, x, y) & 1}`);
      if (name) {
        // Copa e tronco separados: a copa balança 1 px com o vento.
        const f = this.textures.getFrame("city", name);
        const cut = f.height - 8;
        sprites.push({ frame: name, x: sx, y: baseY, oy: 1, crop: [0, cut, f.width, 8], depth: spriteDepth(1) });
        sprites.push({ frame: name, x: sx, y: baseY, oy: 1, crop: [0, 0, f.width, cut], depth: spriteDepth(2), sway: { ph: (x * 7 + y * 13) % 6.28 } });
        shadows.push([sx, sy, 12, 0.5]);
      }
    }
    if (city.wires[i]) sprites.push({ frame: "power_pole", x: sx, y: sy + 3, oy: 1, depth: spriteDepth(3) });

    const flatCount = flat.length;
    for (const op of sprites) flat.push(op);
    return { ops: flat, flatCount, shadows };
  }

  /** Sprites de cada tile, a descrição (ops) com que foram criados e as sombras que projetam. */
  private tiles = new Map<number, { ops: SpriteOp[]; objs: Phaser.GameObjects.Image[]; shadows: Shadow[]; anims: (() => void)[] }>();
  /** Quantos tiles o último redesenho recriou (para medir; 0 = nada mudou na tela). */
  lastChangedTiles = 0;

  /** Recria os sprites de um tile só se a descrição mudou. Devolve true se recriou. */
  private syncTile(i: number, ops: SpriteOp[], flatCount: number, shadows: Shadow[]): boolean {
    const old = this.tiles.get(i);
    if (old && old.ops.length === ops.length && old.ops.every((o, k) => sameOp(o, ops[k]))) {
      old.shadows = shadows;
      return false;
    }
    if (old) this.dropTile(old);
    const anims: (() => void)[] = [];
    const objs = ops.map((op, k) => {
      const img = new Phaser.GameObjects.Image(this, op.x, op.y, op.tex ?? "city", op.tex ? undefined : op.frame);
      img.setOrigin(op.ox ?? 0.5, op.oy ?? 0.5).setDepth(op.depth);
      if (op.alpha !== undefined) img.setAlpha(op.alpha);
      if (op.tint !== undefined) img.setTint(op.tint);
      if (op.crop) img.setCrop(...op.crop);
      (k < flatCount ? this.flatLayer : this.spriteLayer).add(img);
      // Ambiente vivo: o mar ondula, a espuma vai e volta e as copas balançam (ver ambient).
      if (op.wave) {
        const w = { img, k: op.wave.k, slow: op.wave.slow };
        this.waves.add(w);
        anims.push(() => this.waves.delete(w));
      }
      if (op.foam) {
        const f = { img, x: op.x, y: op.y, dx: op.foam.dx, dy: op.foam.dy, ph: op.foam.ph, d: -1 };
        this.foams.add(f);
        anims.push(() => this.foams.delete(f));
      }
      if (op.sway) {
        const t = { img, x: op.x, ph: op.sway.ph, wx: op.x, off: 0 };
        this.swaying.add(t);
        anims.push(() => this.swaying.delete(t));
      }
      return img;
    });
    this.tiles.set(i, { ops, objs, shadows, anims });
    return true;
  }

  /** Apaga os sprites de um tile (e tira-os das animações). */
  private dropTile(entry: { objs: Phaser.GameObjects.Image[]; anims: (() => void)[] }) {
    for (const o of entry.objs) o.destroy();
    for (const off of entry.anims) off();
  }



  /** Camadas de visualização (energia, zonas) por cima de tudo. */
  private drawOverlay(city: CityState) {
    const { overlay } = useGame.getState();
    const o = this.overlayG.clear();
    // Visão subterrânea: a cidade fica translúcida para mostrar os canos e o abastecimento.
    const underground = overlay === "water";
    this.spriteLayer.setAlpha(underground ? 0.3 : 1);
    this.flatLayer.setAlpha(underground ? 0.45 : 1);
    if (underground) {
      const water = computeWater(city);
      for (let i = 0; i < water.conductive.length; i++) {
        if (!water.conductive[i]) continue;
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        o.fillStyle(water.watered[i] ? 0x3a8ad8 : 0xb04a3a, water.watered[i] ? 0.35 : 0.3);
        this.diamond(o, sx, sy, 0.95);
      }
      // Canos: linhas grossas entre vizinhos (e um ponto em cano isolado).
      o.lineStyle(3, 0x9ad0ff, 1);
      for (let y = 0; y < city.height; y++)
        for (let x = 0; x < city.width; x++) {
          if (!city.pipes[y * city.width + x]) continue;
          const a = iso(x, y);
          o.fillStyle(0x9ad0ff, 1);
          o.fillRect(a.sx - 2, a.sy - 1, 4, 3);
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
          ] as const) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < city.width && ny < city.height && city.pipes[ny * city.width + nx]) {
              const n = iso(nx, ny);
              o.lineBetween(a.sx, a.sy, n.sx, n.sy);
            }
          }
        }
    } else if (overlay === "power") {
      const power = computePower(city);
      for (let i = 0; i < power.conductive.length; i++) {
        if (!power.conductive[i]) continue;
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        o.fillStyle(power.powered[i] ? 0xf5e04a : 0xe03030, 0.45);
        this.diamond(o, sx, sy, 0.95);
      }
    } else if (overlay === "zones") {
      for (let i = 0; i < city.zoneType.length; i++) {
        const z = city.zoneType[i];
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        o.fillStyle(z ? ZONES[ZONE_KINDS[z - 1]].color : 0x000000, z ? 0.6 : 0.35);
        this.diamond(o, sx, sy, 0.95);
      }
    } else this.drawHeatmap(city, o, overlay);
  }

  /** Mapas de calor da Fase 7: crime, poluição, valor do solo e cobertura de serviços. */
  private drawHeatmap(city: CityState, o: Phaser.GameObjects.Graphics, overlay: string) {
    if (overlay === "traffic") {
      // Trânsito: vias por carga (verde → amarelo → vermelho) e lotes sem emprego ao alcance (roxo).
      const t = computeTraffic(city);
      for (let i = 0; i < city.zoneType.length; i++) {
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        if (t.capacity[i]) {
          const r = t.load[i] / t.capacity[i];
          o.fillStyle(r >= 1 ? 0xe03030 : r >= 0.5 ? 0xf0c040 : 0x40c060, r > 0 ? 0.65 : 0.25);
          this.diamond(o, sx, sy, 0.95);
        } else if (t.failed[i]) {
          o.fillStyle(0xa040d0, 0.5);
          this.diamond(o, sx, sy, 0.95);
        }
      }
      return;
    }
    if (overlay !== "crime" && overlay !== "pollution" && overlay !== "landValue" && overlay !== "coverage") return;
    const f = computeServices(city, buildingStatus(city, computePower(city).powered));
    const lerp = (a: number, b: number, t: number) => {
      const ch = (sh: number) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t);
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    };
    for (let i = 0; i < city.zoneType.length; i++) {
      const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
      let color = 0;
      let alpha = 0;
      if (overlay === "crime" || overlay === "pollution") {
        const v = (overlay === "crime" ? f.crime[i] : f.pollution[i]) / 100;
        if (v < 0.03) continue;
        color = overlay === "crime" ? lerp(0xf0d040, 0xd02020, v) : lerp(0xb0a070, 0x5a3a1a, v);
        alpha = 0.25 + v * 0.5;
      } else if (overlay === "landValue") {
        const v = f.landValue[i] / 100;
        color = lerp(0xa03a2a, 0x40d070, v);
        alpha = 0.45;
      } else {
        // Cobertura: polícia (azul) e bombeiros (vermelho) somados.
        const p = f.police[i];
        const fi = f.fire[i];
        if (p < 0.05 && fi < 0.05) continue;
        color = p >= fi ? 0x3a6ad8 : 0xd84a3a;
        if (p > 0.05 && fi > 0.05) color = 0xa050c8;
        alpha = 0.2 + Math.max(p, fi) * 0.45;
      }
      o.fillStyle(color, alpha);
      this.diamond(o, sx, sy, 0.95);
    }
  }

  /** Renderização por formas (usada só se a folha de sprites não carregar). */
  private redrawShapes() {
    const { city, serverState, overlay } = useGame.getState();
    if (!city) return;
    const biome = BIOMES[city.biome];

    const terrainKey = `${city.seed}:${city.biome}`;
    if (terrainKey !== this.lastTerrainKey) {
      this.lastTerrainKey = terrainKey;
      const g = this.terrainG.clear();
      for (let y = 0; y < city.height; y++)
        for (let x = 0; x < city.width; x++) {
          const { sx, sy } = iso(x, y);
          const water = city.terrain[y * city.width + x] !== 0;
          const base = water ? 0x2f5f9e : biome.grass;
          g.fillStyle((x + y) % 2 === 0 ? base : shade(base, 0.92), 1);
          this.diamond(g, sx, sy);
        }
    }

    const power = computePower(city);
    const status = buildingStatus(city, power.powered);
    const syncedMaxId = (serverState?.nextId ?? 1) - 1;
    const buildingAt = new Map(city.buildings.map((b) => [b.y * city.width + b.x, b]));
    const g = this.buildG.clear();

    // Desenha em ordem de profundidade (x + y crescente) para a sobreposição isométrica correta.
    for (let d = 0; d <= city.width + city.height - 2; d++) {
      for (let x = Math.max(0, d - city.height + 1); x <= Math.min(d, city.width - 1); x++) {
        const y = d - x;
        const i = y * city.width + x;
        const { sx, sy } = iso(x, y);
        const b = buildingAt.get(i);
        const zone = city.zoneType[i];

        if (b) {
          const def = BUILDINGS[b.type];
          const alpha = b.id > syncedMaxId ? 0.75 : 1;
          if (def.linear || b.type === "onramp") {
            g.fillStyle(def.color, alpha);
            this.diamond(g, sx, sy, 0.98);
            g.fillStyle(0xd8c04a, alpha);
            g.fillRect(sx - 1, sy - 1, 2, 2);
          } else {
            this.box(g, sx, sy, def.color, def.height, alpha);
            const st = status.get(b.id);
            // Alerta: sem estrada (vermelho), sem energia (amarelo) ou faltando trabalhadores (laranja).
            if (st && !st.connected) this.alert(g, sx, sy - def.height, 0xe03030);
            else if (st && !st.powered) this.alert(g, sx, sy - def.height, 0xf5e04a);
            else if (st && st.efficiency < 1) this.alert(g, sx, sy - def.height, 0xf0a030);
          }
        } else if (zone) {
          const zdef = ZONES[ZONE_KINDS[zone - 1]];
          const lvl = city.zoneLevel[i];
          const dense = city.zoneDensity[i] === 1;
          if (lvl === 0) {
            // Lote vazio: terreno tingido com a cor da zona (mais forte se denso).
            g.fillStyle(zdef.color, dense ? 0.55 : 0.35);
            this.diamond(g, sx, sy, 0.9);
            g.lineStyle(1, shade(zdef.color, 0.6), 0.8);
            this.diamondOutline(g, sx, sy, 0.9);
          } else {
            const h = 4 + lvl * (dense ? 7 : 5);
            this.box(g, sx, sy, zdef.color, h, 1, dense ? 0.86 : 0.7);
            // Janelinhas para dar textura de prédio.
            g.fillStyle(0xfff2b0, 0.8);
            for (let k = 0; k < lvl; k++) g.fillRect(sx - 6, sy - 5 - k * (dense ? 7 : 5), 2, 2);
            if (!power.powered[i]) this.alert(g, sx, sy - h, 0xf5e04a);
          }
        }

        if (city.wires[i]) {
          // Poste + cabos até os vizinhos com linha.
          g.fillStyle(0x3a2a1a, 1);
          g.fillRect(sx - 1, sy - 12, 2, 12);
          g.lineStyle(1, 0x1a1a1a, 0.9);
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
          ] as const) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < city.width && ny < city.height && city.wires[ny * city.width + nx]) {
              const n = iso(nx, ny);
              g.lineBetween(sx, sy - 11, n.sx, n.sy - 11);
            }
          }
        }
      }
    }

    const o = this.overlayG.clear();
    if (overlay === "power") {
      for (let i = 0; i < power.conductive.length; i++) {
        if (!power.conductive[i]) continue;
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        o.fillStyle(power.powered[i] ? 0xf5e04a : 0xe03030, 0.45);
        this.diamond(o, sx, sy, 0.95);
      }
    } else if (overlay === "zones") {
      for (let i = 0; i < city.zoneType.length; i++) {
        const z = city.zoneType[i];
        const { sx, sy } = iso(i % city.width, Math.floor(i / city.width));
        o.fillStyle(z ? ZONES[ZONE_KINDS[z - 1]].color : 0x000000, z ? 0.6 : 0.35);
        this.diamond(o, sx, sy, 0.95);
      }
    } else this.drawHeatmap(city, o, overlay);
    this.drawHover();
  }

  private drawHover() {
    const g = this.hoverG.clear();
    const { phase, tool } = useGame.getState();
    const color = phase === "focus" ? 0xff6060 : 0xffffff;
    if (this.areaFrom && this.hover && isAreaTool(tool)) {
      // Prévia do retângulo de zoneamento.
      const [ax, bx] = [Math.min(this.areaFrom.x, this.hover.x), Math.max(this.areaFrom.x, this.hover.x)];
      const [ay, by] = [Math.min(this.areaFrom.y, this.hover.y), Math.max(this.areaFrom.y, this.hover.y)];
      g.fillStyle(color, 0.25);
      g.lineStyle(1, color, 0.9);
      for (let y = ay; y <= by; y++)
        for (let x = ax; x <= bx; x++) {
          const { sx, sy } = iso(x, y);
          this.diamond(g, sx, sy, 0.95);
        }
      return;
    }
    if (!this.hover) return;
    // Construção grande: prévia do quadrado inteiro (vermelho se não couber).
    const n = tool && tool in BUILDINGS ? footprintOf(tool as BuildingType) : 1;
    if (n > 1) {
      const city = useGame.getState().city;
      const bad = !city || bigAreaError(city, this.hover.x, this.hover.y, n) !== null;
      const col = bad ? 0xff5050 : color;
      g.fillStyle(col, 0.18);
      g.lineStyle(1, col, 0.9);
      for (let dy = 0; dy < n; dy++)
        for (let dx = 0; dx < n; dx++) {
          const p = iso(this.hover.x + dx, this.hover.y + dy);
          this.diamond(g, p.sx, p.sy, 0.95);
          this.diamondOutline(g, p.sx, p.sy);
        }
      return;
    }
    const { sx, sy } = iso(this.hover.x, this.hover.y);
    g.lineStyle(1, color, 0.9);
    this.diamondOutline(g, sx, sy);
  }
}
