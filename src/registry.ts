// The single list of generators. UI, pages and search derive from this; nothing else lists generators.

import type { GeneratorDef, Params } from './core/generator';
import { developerGenerators } from './core/generators/developer';
import { encryptionGenerators } from './core/generators/encryption';
import { enterpriseGenerators } from './core/generators/enterprise';
import { passwordGenerators } from './core/generators/passwords';
import { policyGenerators } from './core/policies';

/** Type-erased generator, as stored in the registry. */
export type AnyGenerator = GeneratorDef<Params>;

export const generators: readonly AnyGenerator[] = [
  ...passwordGenerators,
  ...developerGenerators,
  ...encryptionGenerators,
  ...policyGenerators,
  ...enterpriseGenerators,
];

const byId = new Map<string, AnyGenerator>();
for (const g of generators) {
  if (byId.has(g.id)) throw new Error(`duplicate generator id: ${g.id}`);
  byId.set(g.id, g);
}

export function findGenerator(id: string): AnyGenerator | undefined {
  return byId.get(id);
}

export function getGenerator(id: string): AnyGenerator {
  const g = byId.get(id);
  if (!g) throw new RangeError(`unknown generator: ${id}`);
  return g;
}
