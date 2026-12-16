import type { NodConfig } from "@/src/config/schema";

// Matching a guest's question (in English, as the agent passes it) against known questions: the property FAQ now, answers
// a manager taught later (P10). Words are lower-cased, stripped of punctuation and stop words (config/nod.json learn.stopwords),
// and compared with the Jaccard index; at or above learn.jaccard_min is a match. Deterministic: no model, no embeddings.

export type Known = { topic?: string; question_en: string; answer_en: string };

export type Match = Known & { score: number };

export function words(text: string, stop: readonly string[]): Set<string> {
  const skip = new Set(stop);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/[\s-]+/)
      .filter((w) => w && !skip.has(w)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / (a.size + b.size - both);
}

/** The best known answer for a question: an exact topic wins, else the highest Jaccard score at or above the threshold. */
export function bestMatch(question: string, topic: string | undefined, known: readonly Known[], learn: NodConfig["learn"]): Match | null {
  const t = topic?.trim().toLowerCase();
  const byTopic = t ? known.find((k) => k.topic === t) : undefined;
  if (byTopic) return { ...byTopic, score: 1 };
  const q = words(question, learn.stopwords);
  let best: Match | null = null;
  for (const k of known) {
    const score = jaccard(q, words(k.question_en, learn.stopwords));
    if (score >= learn.jaccard_min && (!best || score > best.score)) best = { ...k, score };
  }
  return best;
}
