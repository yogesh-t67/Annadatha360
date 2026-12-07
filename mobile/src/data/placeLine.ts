/**
 * Place names joined for one line ("Kakumanu, Guntur"), each name once: a village often has its mandal's name
 * (Kakumanu village in Kakumanu mandal), and "Kakumanu, Kakumanu, Guntur" reads like a mistake.
 */
export function placeLine(parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const name = (raw ?? '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.join(', ');
}
