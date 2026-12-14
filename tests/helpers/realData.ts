import { readFileSync } from 'node:fs';
import type { RealData } from '../../src/engine/types';

let cached: RealData | null = null;
export function loadRealData(): RealData {
  if (cached) return cached;
  const load = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  cached = {
    catalog: load('data/catalog.json'),
    prices: load('data/real/prices.json'),
    indices: load('data/real/indices.json'),
    macro: load('data/real/macro.json'),
    events: load('data/real/events.json'),
  };
  return cached;
}
