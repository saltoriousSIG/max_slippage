export function randomInt(minInclusive: number, maxInclusive: number): number {
  const min = Math.ceil(minInclusive);
  const max = Math.floor(maxInclusive);
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function deterministicRatio(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const normalized = (hash >>> 0) / 4294967295;
  return normalized;
}

export function deterministicRange(seed: string, minInclusive: number, maxInclusive: number): number {
  if (minInclusive > maxInclusive) {
    throw new Error("deterministicRange min cannot exceed max");
  }
  const ratio = deterministicRatio(seed);
  return Math.floor(minInclusive + ratio * (maxInclusive - minInclusive));
}
