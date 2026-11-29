/**
 * Item list text -> sections.
 * "# Name" starts a section, every other line is an item.
 * Anything after a "|" is ignored (the old "Item | count" syntax).
 */
export function parseList(text) {
  const sections = [];
  for (const line of String(text || "").split("\n")) {
    const x = line.trim();
    if (!x) continue;
    if (x[0] === "#") sections.push({ t: x.slice(1).trim() || "Items", items: [] });
    else {
      if (!sections.length) sections.push({ t: "Items", items: [] });
      const name = x.split("|")[0].trim();
      if (name) sections[sections.length - 1].items.push(name);
    }
  }
  return sections;
}

/** Items that appear more than once in the same list (they would share one row). */
export function findDuplicates(text) {
  const seen = new Set();
  const dup = new Set();
  for (const s of parseList(text)) for (const it of s.items) (seen.has(it) ? dup : seen).add(it);
  return [...dup];
}
