import type { Brief, SearchItem, FactoryEntry } from './contracts.ts';
type CatalogFactory = SearchItem &
	Pick<FactoryEntry, 'permissions' | 'context'> & { hasSteps: boolean };
type CatalogModule = Omit<SearchItem, 'summary'> & { job: string };
type Embed = (texts: string[]) => ReadonlyMap<string, number[]>;
function cosine(a: number[], b: number[]) {
	const dot = a.reduce((sum, n, i) => sum + n * b[i]!, 0);
	return dot / (Math.hypot(...a) * Math.hypot(...b));
}
function tokens(text: string) {
	return new Set(
		text
			.replace(/([a-z])([A-Z])/g, '$1 $2')
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.map((t) => t.replace(/s$/, ''))
			.filter((t) => t.length > 2 && !['and', 'the', 'for', 'with', 'from', 'one'].includes(t))
	);
}
function rank<T extends SearchItem>(queries: string[], entries: T[], embed: Embed) {
	const describe = (e: T) =>
		e.name.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('-', ' ') + '. ' + e.summary;
	const vectors = embed([...queries, ...entries.map(describe)]);
	return queries.map((query) => {
		const terms = tokens(query);
		return entries
			.map((item) => {
				const text = describe(item);
				const words = tokens(text + ' ' + item.outputs.join(' '));
				const overlap = [...terms].filter((w) => words.has(w)).length / Math.max(1, terms.size);
				const similarity = cosine(vectors.get(query)!, vectors.get(text)!);
				return { ...item, similarity, score: 0.65 * similarity + 0.35 * overlap };
			})
			.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
	});
}
export function searchCatalog<T extends CatalogFactory>(
	brief: Brief,
	entries: T[],
	loadModules: () => readonly CatalogModule[],
	embed: Embed,
	model: string
) {
	if (!brief.goal.trim()) throw Error('Missing goal');
	const ranked = rank([brief.goal], entries, embed)[0]!;
	const covers = ranked.filter(
		(f) => brief.outputs?.length && brief.outputs.every((o) => f.outputs.includes(o))
	);
	const matches = covers.filter(
		(f) =>
			f.hasSteps &&
			brief.context &&
			brief.context.app === f.context.app &&
			brief.context.actsFor === f.context.actsFor &&
			brief.context.environment === f.context.environment &&
			brief.permissions &&
			f.permissions.every((p) =>
				brief.permissions!.some((a) => a.action === p.action && a.scope === p.scope)
			)
	);
	const base = { brief, scanned: entries.length, shortlist: ranked.slice(0, 3), model };
	if (matches.length === 1)
		return { ...base, action: 'reuse' as const, factory: matches[0], modules: [] };
	// No guessed requirements. Contradictory or incomplete evidence goes to a human.
	if (
		covers.length ||
		!brief.outputs?.length ||
		!brief.context ||
		!brief.permissions ||
		!brief.jobs?.length
	)
		return { ...base, action: 'review' as const, candidates: covers, modules: [] };
	const modules = loadModules().map((m) => ({ ...m, summary: m.job }));
	const results = rank(brief.jobs, modules, embed);
	return {
		...base,
		action: 'consider composition' as const,
		moduleCount: modules.length,
		modules: brief.jobs.map((job, i) => ({ job, candidates: results[i]!.slice(0, 3) }))
	};
}
