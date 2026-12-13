// Event Bus mínimo entre Phaser e React — apenas eventos de interface.
// O estado do jogo em si vive no Zustand (fonte única de verdade).

/** O que a câmera mostra, em px do mundo da cena, e a rotação dela (0–3). */
export type CameraView = { x0: number; y0: number; x1: number; y1: number; rot: number };

type Events = {
  "tile:click": { x: number; y: number };
  "tile:hover": { x: number; y: number } | null;
  /** Toque ou clique num tile sem ferramenta de obra: fixa as informações dele (para o botão Reparar etc.). */
  "tile:select": { x: number; y: number } | null;
  "area:select": { x0: number; y0: number; x1: number; y1: number };
  /** Girar a câmera 90°: −1 = anti-horário, 1 = horário. */
  "camera:rotate": number;
  /** Legenda do passeio: quem a câmera acompanha e o que faz (null = sem passeio). */
  "tour:info": string | null;
  /** A câmera andou, aproximou ou girou (para o minimapa). */
  "camera:view": CameraView;
  /** Levar a câmera até um ponto do mundo (px da cena), ex.: toque no minimapa. */
  "camera:goto": { sx: number; sy: number };
  /** Clique num morador na rua: abre a ficha dele. */
  "person:click": number;
};

type Handler<K extends keyof Events> = (payload: Events[K]) => void;

const handlers: { [K in keyof Events]?: Set<Handler<K>> } = {};

export const bus = {
  on<K extends keyof Events>(event: K, fn: Handler<K>) {
    (handlers[event] ??= new Set() as never).add(fn as never);
    return () => handlers[event]?.delete(fn as never);
  },
  emit<K extends keyof Events>(event: K, payload: Events[K]) {
    handlers[event]?.forEach((fn) => (fn as Handler<K>)(payload));
  },
};
