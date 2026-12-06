// @harness-uid u_jrlzjr2ao6
import type { Edge } from './compare.types';
import type { Page, Rect, Row } from './inputs';

export function cropOverlap(a: Rect, b: Rect) {
	const length = (start: number, end: number) => Math.max(0, end - start);
	const width = length(Math.max(a.x, b.x), Math.min(a.x + a.width, b.x + b.width));
	const height = length(Math.max(a.y, b.y), Math.min(a.y + a.height, b.y + b.height));
	const common = width * height;
	return common / (a.width * a.height + b.width * b.height - common);
}

/** A geometric lead for review may correspond to a nested control or a shared frame. */
export function closestCrops(reference: Row, generated: Row[]) {
	const rect = reference.rect;
	if (!rect) return [];
	const scored = generated.flatMap((row) =>
		row.rect ? [{ row, iou: cropOverlap(rect, row.rect) }] : []
	);
	const best = scored.reduce((maximum, candidate) => Math.max(maximum, candidate.iou), 0);
	return scored.filter((candidate) => best > 0 && candidate.iou === best);
}

function newNames(rows: Row[]) {
	const byName = new Map<string, Row[]>();
	for (const row of rows.filter((r) => r.status === 'build' || r.status === 'planned reuse')) {
		const key = row.name.trim().toLowerCase().replace(/\s+/g, ' ');
		byName.set(key, [...(byName.get(key) ?? []), row]);
	}
	return byName;
}

function identities(reference: Row[], generated: Row[]) {
	const ids = new Set(reference.map((r) => r.id));
	const mapping = new Map(generated.filter((g) => ids.has(g.id)).map((g) => [g.id, g.id]));
	const left = newNames(reference),
		right = newNames(generated);
	for (const [name, refs] of left) {
		const gens = right.get(name);
		if (
			refs.length === 1 &&
			gens?.length === 1 &&
			!mapping.has(refs[0].id) &&
			!mapping.has(gens[0].id)
		)
			mapping.set(gens[0].id, refs[0].id);
	}
	return mapping;
}

function pairRows(reference: Row[], generated: Row[], mapping: Map<string, string>) {
	const gen = new Map(generated.map((g) => [mapping.get(g.id) ?? g.id, g]));
	const ref = new Map(reference.map((r) => [r.id, r]));
	return [...new Set([...ref.keys(), ...gen.keys()])].map((id) => ({
		id,
		reference: ref.get(id),
		generated: gen.get(id)
	}));
}

function aliases(page: Page, mapping: Map<string, string>) {
	const names = new Map<string, Set<string>>();
	for (const r of [...page.parts, ...page.data]) {
		const ids = names.get(r.name) ?? new Set();
		ids.add(mapping.get(r.id) ?? r.id);
		names.set(r.name, ids);
	}
	return (label: string) => {
		const ids = names.get(label);
		return mapping.get(label) ?? (ids?.size === 1 ? [...ids][0] : label);
	};
}

function edges(rows: Row[], consumer: (id: string) => string, mapping: Map<string, string>) {
	const result = new Map<string, Edge>();
	for (const row of rows) {
		for (const value of row.usedBy) {
			const edge = { caller: consumer(value), used: mapping.get(row.id) ?? row.id };
			result.set(JSON.stringify([edge.caller, edge.used]), edge);
		}
	}
	return result;
}

function compareEdges(reference: Map<string, Edge>, generated: Map<string, Edge>) {
	const shared = [...reference.keys()].filter((key) => generated.has(key));
	const difference = (a: Map<string, Edge>, b: Map<string, Edge>) =>
		[...a].filter(([key]) => !b.has(key)).map(([, e]) => e);
	return {
		found: shared.length,
		missed: difference(reference, generated),
		extra: difference(generated, reference)
	};
}

export function comparePlans(reference: Page, generated: Page) {
	if (reference.target !== generated.target)
		throw new TypeError('Cannot score different target pages');
	const mapping = identities(reference.parts, generated.parts);
	const sameBoard =
		reference.artboard === generated.artboard && reference.artboardBlob === generated.artboardBlob;
	const parts = pairRows(reference.parts, generated.parts, mapping).map((pair) => {
		const a = pair.reference?.rect,
			b = pair.generated?.rect;
		return { ...pair, iou: sameBoard && a && b ? cropOverlap(a, b) : undefined };
	});
	const empty = new Map<string, string>();
	const uses = compareEdges(
		edges(reference.parts, (id) => id, empty),
		edges(generated.parts, (id) => mapping.get(id) ?? id, mapping)
	);
	const dataUses = compareEdges(
		edges(reference.data, aliases(reference, empty), empty),
		edges(generated.data, aliases(generated, mapping), empty)
	);
	return {
		parts,
		data: pairRows(reference.data, generated.data, empty),
		uses,
		dataUses,
		sameBoard
	};
}
