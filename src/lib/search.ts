import type { AnyGenerator } from '../registry';

type Translate = (key: string) => string;

/** Lowercase and fold Arabic spelling variants so typing without diacritics or hamza still matches. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel, dagger alef, tatweel
    .replace(/[\u0622\u0623\u0625]/g, '\u0627') // alef with madda/hamza -> alef
    .replace(/\u0649/g, '\u064A') // alef maqsura -> yeh
    .replace(/\u0629/g, '\u0647'); // teh marbuta -> heh
}

/**
 * Generators matching every whitespace-separated word of `query` in their title, description,
 * id or category, best matches first. An empty query returns everything in registry order.
 */
export function searchGenerators(query: string, items: readonly AnyGenerator[], t: Translate): AnyGenerator[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  const scored: { g: AnyGenerator; score: number; order: number }[] = [];
  items.forEach((g, order) => {
    const title = normalize(t(g.titleKey));
    const id = g.id.toLowerCase();
    const rest = normalize(`${t(g.descriptionKey)} ${t(`category.${g.category}`)}`);
    let score = 0;
    for (const w of words) {
      if (title.startsWith(w)) score += 4;
      else if (title.includes(w)) score += 3;
      else if (id.includes(w)) score += 2;
      else if (rest.includes(w)) score += 1;
      else return;
    }
    scored.push({ g, score, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.g);
}
