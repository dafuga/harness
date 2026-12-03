// @harness-uid u_cci2xipmqb
import type { Named } from './designComparison.types';
import { cropOverlap } from './compare';
import { key, type Design, type Match, type Review } from './designInputs';

function align<T extends Named>(left: T[], right: T[], reviewed: Match[], multiple: boolean) {
	const reference = new Map(left.map((r) => [key(r.name), r]));
	const generated = new Map(right.map((r) => [key(r.name), r]));
	const matches: { ref: T; gen: T; reason: string }[] = [];
	const usedRef = new Set<string>(),
		usedGen = new Set<string>(),
		pairs = new Set<string>();
	function addMatch(a: string, b: string, reason: string) {
		const ref = reference.get(a),
			gen = generated.get(b),
			pair = JSON.stringify([a, b]);
		if (!ref || !gen)
			throw new TypeError('Review names an unknown design concept: ' + a + ' / ' + b);
		if (pairs.has(pair) || (!multiple && (usedRef.has(a) || usedGen.has(b))))
			throw new TypeError('Conflicting design correspondence: ' + a + ' / ' + b);
		matches.push({ ref, gen, reason });
		pairs.add(pair);
		usedRef.add(a);
		usedGen.add(b);
	}
	for (const m of reviewed) addMatch(key(m.reference), key(m.generated), m.reason);
	for (const name of reference.keys()) {
		if (generated.has(name) && !usedRef.has(name) && !usedGen.has(name))
			addMatch(name, name, 'Same design label');
	}
	return {
		matches,
		found: usedRef.size,
		missed: left.filter((r) => !usedRef.has(key(r.name))),
		extra: right.filter((r) => !usedGen.has(key(r.name)))
	};
}
function uses(parts: Design['parts'], translate: (s: string) => string) {
	const edges = new Map<string, string>();
	for (const p of parts)
		for (const child of p.uses) {
			const from = translate(p.name),
				to = translate(child);
			edges.set(JSON.stringify([from, to]), from + ' → ' + to);
		}
	return edges;
}
function decisions(ref: Design['parts'][number], gen: Design['parts'][number]) {
	if (!ref.action) return undefined;
	return ref.action === gen.action && (!ref.library || key(ref.library) === key(gen.library ?? ''));
}
export function compareDesign(reference: Design, generated: Design, reviewed: Review) {
	if (reference.page !== generated.page) throw new TypeError('Different design target pages');
	const sameBoard =
		reference.board.path === generated.board.path && reference.board.blob === generated.board.blob;
	const parts = align(reference.parts, generated.parts, reviewed.parts, false);
	const needs = align(reference.needs, generated.needs, reviewed.needs, true);
	const mapping = new Map(parts.matches.map((m) => [key(m.gen.name), m.ref.name]));
	const refNames = new Map(reference.parts.map((r) => [key(r.name), r.name]));
	const left = uses(reference.parts, (s) => refNames.get(key(s))!);
	const right = uses(generated.parts, (s) => mapping.get(key(s)) ?? '[extra] ' + s);
	const visual = parts.matches.map((m) => ({
		...m,
		decision: decisions(m.ref, m.gen),
		iou: sameBoard && m.ref.rect && m.gen.rect ? cropOverlap(m.ref.rect, m.gen.rect) : undefined
	}));
	const delta = (a: Map<string, string>, b: Map<string, string>) =>
		[...a].filter(([k]) => !b.has(k)).map(([, v]) => v);
	return {
		parts,
		visual,
		needs,
		sameBoard,
		edges: {
			found: [...left.keys()].filter((k) => right.has(k)).length,
			missed: delta(left, right),
			extra: delta(right, left)
		}
	};
}
