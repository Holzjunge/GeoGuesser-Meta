// Lädt alle Inhalte. fetchJson(path) liefert geparstes JSON (Browser: fetch, Node: fs).
export async function loadContent(fetchJson) {
  const [chapters, countries] = await Promise.all([
    fetchJson('data/chapters.json'),
    fetchJson('data/countries.json'),
  ]);
  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  const lists = await Promise.all(
    sorted.map(async (c) => {
      try {
        const list = await fetchJson(`data/q/${c.id}.json`);
        return Array.isArray(list) ? list : [];
      } catch {
        return []; // fehlende Kapiteldatei = leere Liste
      }
    }),
  );
  const questions = lists.flat();
  const byId = new Map(questions.map((q) => [q.id, q]));
  return { chapters: sorted, questions, countries, byId };
}
