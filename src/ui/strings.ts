/** Every text the player reads. */
export const STRINGS = {
  title: 'Antychrist',
  phases: { dawn: 'alba', day: 'giorno', dusk: 'crepuscolo', night: 'notte' },
  seasons: { spring: 'primavera', summer: 'estate', autumn: 'autunno' },
  speeds: { paused: 'Pausa', normal: '1×', fast: '3×', fastest: '10×' },
  moment: (day: number, phase: string, season: string) => `Giorno ${day}, ${phase} · ${season}`,
  yearOver: 'L’anno è finito',
  seed: (seed: number) => `Mappa n. ${seed}`,
  newMap: 'Nuova mappa',
} as const;
