/** How close a measure is to the threshold of the predator that reads it. */
export type Level = 'calm' | 'near' | 'over';

/** One rule for the legend and for the label under the pointer; `share` is the value divided by the threshold. */
export function levelOf(share: number): Level {
  return share >= 1 ? 'over' : share >= 0.7 ? 'near' : 'calm';
}
