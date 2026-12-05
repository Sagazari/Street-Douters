// Catálogo de carros da loja. Preços em moedas (ajuste à vontade).
export type Wing = "gt" | "big" | "duck" | "small" | "none";
export type Lamps = "round4" | "bar" | "twin" | "slim";
export type Stats = { maxSpeed: number; turn: number; drift: number };

export type CarSpec = {
  id: string;
  name: string;
  model: string;
  tag: string;
  blurb: string;
  price: number;
  body: string;
  light: string;
  dark: string;
  /** cor do teto / capô (dois tons), se diferente */
  accent?: string;
  /** faixa de corrida central */
  stripe?: string;
  rim: string;
  wing: Wing;
  lamps: Lamps;
  popUps: boolean;
  scoop: boolean;
  /** altura do teto e fastback (0 = notchback, 1 = fastback) */
  roof: number;
  fastback: number;
  /** largura e comprimento visuais relativos */
  wide: number;
  long: number;
  stats: Stats;
};

export const CARS: CarSpec[] = [
  {
    id: "skyline", name: "SKYLINE", model: "GT-R R34", tag: "2.6L TWIN TURBO", price: 0,
    blurb: "O lendário. Turbo que assobia e faz stu-tu-tu-tu.",
    body: "#2f6fe0", light: "#5b95f5", dark: "#1b459e", rim: "#d9dde3", wing: "gt", lamps: "round4",
    popUps: false, scoop: true, roof: 1.38, fastback: 0.2, wide: 1, long: 1,
    stats: { maxSpeed: 42, turn: 1, drift: 1 },
  },
  {
    id: "ae86", name: "AE86", model: "TRUENO", tag: "4A-GE 1.6L", price: 400,
    blurb: "Leve e traseira solta. O rei do drift.",
    body: "#f4f4f2", light: "#ffffff", dark: "#b9bbbd", accent: "#1c1c1f", rim: "#c9ccd2", wing: "none", lamps: "slim",
    popUps: true, scoop: false, roof: 1.3, fastback: 0.55, wide: 0.94, long: 0.93,
    stats: { maxSpeed: 39, turn: 1.18, drift: 1.35 },
  },
  {
    id: "s15", name: "SILVIA", model: "S15", tag: "SR20DET 2.0L", price: 900,
    blurb: "Equilibrada, fácil de controlar e bonita de ver.",
    body: "#ff8a1f", light: "#ffae5c", dark: "#c25a00", rim: "#2a2a2e", wing: "duck", lamps: "twin",
    popUps: false, scoop: true, roof: 1.33, fastback: 0.35, wide: 0.98, long: 0.98,
    stats: { maxSpeed: 43, turn: 1.1, drift: 1.2 },
  },
  {
    id: "evo", name: "LANCER", model: "EVO IX", tag: "4G63 TURBO AWD", price: 1500,
    blurb: "Tração total: gruda no asfalto e faz curva fechada.",
    body: "#e8ecf2", light: "#ffffff", dark: "#9aa1ad", accent: "#17181c", stripe: "#d62d2d", rim: "#2e3036", wing: "big", lamps: "bar",
    popUps: false, scoop: true, roof: 1.42, fastback: 0, wide: 1.02, long: 1,
    stats: { maxSpeed: 44, turn: 1.3, drift: 0.8 },
  },
  {
    id: "rx7", name: "RX-7", model: "FD3S", tag: "13B ROTARY TWIN TURBO", price: 2400,
    blurb: "Baixo, largo e agressivo. Roda com som de rotativo.",
    body: "#d92b2b", light: "#ff5f5f", dark: "#8f1414", rim: "#e5e7eb", wing: "small", lamps: "round4",
    popUps: true, scoop: false, roof: 1.25, fastback: 0.7, wide: 1.04, long: 1.02,
    stats: { maxSpeed: 46, turn: 1.12, drift: 1.1 },
  },
  {
    id: "supra", name: "SUPRA", model: "MK4", tag: "2JZ-GTE 3.0L", price: 3600,
    blurb: "Motor 2JZ lendário e aerofólio gigante.",
    body: "#8d96a6", light: "#b9c1cf", dark: "#555c69", stripe: "#f2c200", rim: "#f2c200", wing: "big", lamps: "bar",
    popUps: false, scoop: true, roof: 1.34, fastback: 0.6, wide: 1.03, long: 1.04,
    stats: { maxSpeed: 48, turn: 1.0, drift: 1.0 },
  },
  {
    id: "nsx", name: "NSX", model: "TYPE R", tag: "V6 VTEC MID-ENGINE", price: 5200,
    blurb: "Motor central, baixíssimo e o mais veloz da garagem.",
    body: "#f2c200", light: "#ffe066", dark: "#a98400", accent: "#16171a", rim: "#d9dde3", wing: "small", lamps: "slim",
    popUps: false, scoop: false, roof: 1.18, fastback: 1, wide: 1.06, long: 1.05,
    stats: { maxSpeed: 51, turn: 1.15, drift: 0.9 },
  },
];

export const DEFAULT_CAR = "skyline";
export const RENAME_COST = 500;
export const carById = (id: string): CarSpec => CARS.find((c) => c.id === id) ?? (CARS[0] as CarSpec);
