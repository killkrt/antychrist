/** Every text the player reads. */
export const STRINGS = {
  title: 'Antychrist',
  phases: { dawn: 'alba', day: 'giorno', dusk: 'crepuscolo', night: 'notte' },
  seasons: { spring: 'primavera', summer: 'estate', autumn: 'autunno' },
  speeds: { paused: 'Pausa', normal: '1×', fast: '3×', fastest: '10×' },
  moment: (day: number, phase: string, season: string) => `Giorno ${day}, ${phase} · ${season}`,
  workers: (all: number, outside: number) => `Formiche ${all} (${outside} fuori)`,
  stores: (stores: number) => `Scorte ${stores}`,
  yearOver: 'L’anno è finito',
  extinct: (day: number) => `La colonia si è estinta il giorno ${day}`,
  seed: (seed: number) => `Mappa n. ${seed}`,
  newMap: 'Nuova mappa',
  help: 'Trascina per spostarti · tasto destro per girare · rotella per lo zoom · C torna al nido · Spazio pausa · 1 2 3 velocità',
} as const;
