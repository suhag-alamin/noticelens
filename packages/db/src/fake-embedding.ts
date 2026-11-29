import { createHash } from 'node:crypto';
import { EMBEDDING_DIMENSIONS } from './vector';

const FRACTION_DIGITS = 6;

function seedFrom(key: string): number {
  return createHash('sha256').update(key).digest().readUInt32LE(0);
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fakeEmbedding(key: string): number[] {
  const random = mulberry32(seedFrom(key));
  const raw = Array.from({ length: EMBEDDING_DIMENSIONS }, () => random() * 2 - 1);
  const norm = Math.sqrt(raw.reduce((sum, value) => sum + value * value, 0));
  return raw.map((value) => Number((value / norm).toFixed(FRACTION_DIGITS)));
}
