export type MissionStat = "distance" | "coins" | "drift" | "jumps" | "wins" | "games";

export type MissionDef = {
  id: string;
  title: string;
  desc: string;
  stat: MissionStat;
  goal: number;
  rewardCoins: number;
  rewardExp: number;
  givesChest?: boolean;
};

export const MISSIONS: MissionDef[] = [
  { id: "m_dist_1", title: "Aquecendo os Pneus", desc: "Percorra 1.500m em corridas", stat: "distance", goal: 1500, rewardCoins: 200, rewardExp: 120 },
  { id: "m_drift_1", title: "Rei do Drift", desc: "Acumule 250 pts de drift", stat: "drift", goal: 250, rewardCoins: 300, rewardExp: 180 },
  { id: "m_coins_1", title: "Caçador de Ouro", desc: "Colete 40 moedas na pista", stat: "coins", goal: 40, rewardCoins: 250, rewardExp: 150 },
  { id: "m_jumps_1", title: "Voo Urbano", desc: "Execute 15 saltos ou rampas", stat: "jumps", goal: 15, rewardCoins: 220, rewardExp: 140 },
  { id: "m_wins_1", title: "Dominador Online", desc: "Vença 2 partidas online ou ranqueadas", stat: "wins", goal: 2, rewardCoins: 600, rewardExp: 350, givesChest: true },
  { id: "m_dist_2", title: "Maratonista Noturno", desc: "Percorra 6.000m no total", stat: "distance", goal: 6000, rewardCoins: 550, rewardExp: 320, givesChest: true },
];

export type MissionProgress = Record<MissionStat, number>;
