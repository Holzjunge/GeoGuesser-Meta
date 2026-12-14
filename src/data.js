// Lädt alle Inhalte. fetchJson(path) liefert geparstes JSON (Browser: fetch, Node: fs).
// Fehlt eine Datei, muss fetchJson einen Error mit code 'NOT_FOUND' werfen (Browser: HTTP 404, Node: ENOENT).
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
      } catch (err) {
        // Nur "nicht gefunden" = leere Liste; alles andere (z. B. kaputtes JSON) weiterreichen.
        if (err && err.code === 'NOT_FOUND') return [];
        throw err;
      }
    }),
  );
  const questions = lists.flat();
  const byId = new Map(questions.map((q) => [q.id, q]));
  return { chapters: sorted, questions, countries, byId };
}
