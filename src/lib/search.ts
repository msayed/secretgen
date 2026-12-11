import type { AnyGenerator } from '../registry';

type Translate = (key: string) => string;

/**
 * Generators matching every whitespace-separated word of `query` in their title, description,
 * id or category, best matches first. An empty query returns everything in registry order.
 */
export function searchGenerators(query: string, items: readonly AnyGenerator[], t: Translate): AnyGenerator[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  const scored: { g: AnyGenerator; score: number; order: number }[] = [];
  items.forEach((g, order) => {
    const title = t(g.titleKey).toLocaleLowerCase();
    const id = g.id.toLocaleLowerCase();
    const rest = `${t(g.descriptionKey)} ${t(`category.${g.category}`)}`.toLocaleLowerCase();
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
