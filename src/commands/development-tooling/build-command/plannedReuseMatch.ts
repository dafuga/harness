// @harness-uid u_kw7hf3onif
import { singularName } from './componentRegistry';
import type { PlannedModuleInput } from './moduleCatalog.types';
import {
	genericModuleWords,
	moduleSynonyms,
	sharedRolePatterns,
	structuralPrimitivePatterns
} from './plannedReuseLexicon';
import type {
	NamedReview,
	PlannedModuleCandidate,
	PlannedSharedCandidate
} from './plannedReuseMatch.types';
import type { SharedPart } from './settleSharedParts.types';
import type { PlanSections } from './splitPlanParts.types';

const normalizeTextName = (name: string) => name.replace(/[^a-z0-9]/gi, '').toLowerCase();

function inferSharedRole(name: string, description: string): string | undefined {
	for (const [role, pattern] of sharedRolePatterns) if (pattern.test(name)) return role;
	for (const [role, pattern] of sharedRolePatterns) if (pattern.test(description)) return role;
	return undefined;
}

function childPrimitivesOf(partName: string, allShared: SharedPart[]): string[] {
	const target = partName.trim().toLowerCase();
	const out: string[] = [];
	for (const other of allShared) {
		if (other.name.trim().toLowerCase() === target) continue;
		if (!other.usedBy.some((u) => u.trim().toLowerCase() === target)) continue;
		const key = normalizeTextName(other.library || other.name);
		if (key && !out.includes(key)) out.push(key);
	}
	return out;
}

function structuralSet(description: string, children: string[]): Set<string> {
	const set = new Set(children.map(normalizeTextName).filter(Boolean));
	for (const [key, pattern] of structuralPrimitivePatterns) {
		if (pattern.test(description)) set.add(key);
	}
	return set;
}

function jaccard(a: Set<string>, b: Set<string>): { shared: number; score: number } {
	let shared = 0;
	for (const item of a) if (b.has(item)) shared++;
	const union = a.size + b.size - shared;
	return { shared, score: union > 0 ? shared / union : 0 };
}

function scoreSharedCandidate(
	role: string,
	struct: Set<string>,
	candidate: PlannedSharedCandidate
): number {
	if (inferSharedRole(candidate.name, candidate.description) !== role) return 0;
	const candStruct = structuralSet(candidate.description, candidate.children);
	if (candStruct.size < 2) return 0;
	const { shared, score } = jaccard(struct, candStruct);
	const hasLibraryChild = [...struct].some((k) => k !== 'heading' && candStruct.has(k));
	return shared >= 2 && hasLibraryChild && score >= 0.65 ? score : 0;
}

/** Pure: matches a new shared UI part against parts planned in other pages by role + structure. */
export function matchPlannedShared(
	part: SharedPart,
	allShared: SharedPart[],
	candidates: PlannedSharedCandidate[]
): PlannedSharedCandidate | undefined {
	if (!candidates.length) return undefined;
	const exact = candidates.find(
		(c) =>
			singularName(c.name) === singularName(part.name) ||
			normalizeTextName(c.component) === normalizeTextName(part.name)
	);
	if (exact) return exact;
	const role = inferSharedRole(part.name, part.description);
	const struct = structuralSet(part.description, childPrimitivesOf(part.name, allShared));
	if (!role || struct.size < 2) return undefined;
	let best: { candidate: PlannedSharedCandidate; score: number } | undefined;
	for (const candidate of candidates) {
		const score = scoreSharedCandidate(role, struct, candidate);
		if (score > (best?.score ?? 0)) best = { candidate, score };
	}
	return best?.candidate;
}

function renamePlannedPart(
	stages: PlanSections,
	review: NamedReview,
	oldName: string,
	nextName: string
) {
	const taken = new Set([
		...stages.main.sections.map((s) => s.name.toLowerCase()),
		...stages.shared.components.map((c) => c.name.toLowerCase()),
		...review.pictures.map((p) => p.name.toLowerCase())
	]);
	if (oldName === nextName || taken.has(nextName.toLowerCase())) return;
	for (const part of stages.shared.components) {
		if (part.name === oldName) part.name = nextName;
		part.usedBy = [...new Set(part.usedBy.map((u) => (u === oldName ? nextName : u)))];
	}
	for (const pic of review.pictures.slice(1)) if (pic.name === oldName) pic.name = nextName;
	for (const vis of review.visual.slice(1)) if (vis.name === oldName) vis.name = nextName;
}

/**
 * Pure: before marking shared parts `new`, matches them against parts planned in other pages by
 * role + structure, reuses their canonical name, and marks them `reuse-planned`.
 */
export function applyPlannedSharedMatches(
	stages: PlanSections,
	review: NamedReview,
	candidates: PlannedSharedCandidate[]
): void {
	if (!candidates.length) return;
	for (const part of stages.shared.components) {
		if (part.decision !== 'new') continue;
		const hit = matchPlannedShared(part, stages.shared.components, candidates);
		if (!hit) continue;
		part.decision = 'reuse-planned';
		part.library = hit.component;
		part.plannedBy = hit.owner;
		renamePlannedPart(stages, review, part.name, hit.name);
	}
}

function moduleRoleCategory(name: string): 'store-api' | 'actions' | 'capability' {
	if (/\b(?:store|api|client|repository|endpoint|loader|fetcher)\b/i.test(name)) return 'store-api';
	if (/\b(?:actions?|mutations?)\b/i.test(name)) return 'actions';
	return 'capability';
}

function canonicalTokens(text: string): Set<string> {
	const raw = text
		.replace(/\bface\s+id\b/gi, 'faceid')
		.replace(/\btouch\s+id\b/gi, 'touchid')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length >= 3);
	const out = new Set<string>();
	for (const word of raw) {
		const mapped = moduleSynonyms[word] ?? word;
		if (!genericModuleWords.has(mapped)) out.add(mapped);
	}
	return out;
}

function scoreModuleCandidate(
	source: { role: string; nameTokens: Set<string>; fullTokens: Set<string>; minNameScore: number },
	candidate: PlannedModuleCandidate
): number {
	if (moduleRoleCategory(candidate.name) !== source.role) return 0;
	const candName = canonicalTokens(candidate.name);
	if (candName.size < 2) return 0;
	const nameMatch = jaccard(source.nameTokens, candName);
	if (nameMatch.shared < 2 || nameMatch.score < source.minNameScore) return 0;
	const fullMatch = jaccard(
		source.fullTokens,
		canonicalTokens(`${candidate.name} ${candidate.description}`)
	);
	return nameMatch.score * 0.7 + fullMatch.score * 0.3;
}

/** Pure: matches a new non-visual module against modules planned in other pages by role + structure. */
export function matchPlannedModule(
	item: Pick<PlannedModuleInput, 'name' | 'description'>,
	candidates: PlannedModuleCandidate[]
): PlannedModuleCandidate | undefined {
	if (!candidates.length) return undefined;
	const exact = candidates.find((c) => normalizeTextName(c.name) === normalizeTextName(item.name));
	if (exact) return exact;
	const role = moduleRoleCategory(item.name);
	const nameTokens = canonicalTokens(item.name);
	if (nameTokens.size < 2) return undefined;
	const source = {
		role,
		nameTokens,
		fullTokens: canonicalTokens(`${item.name} ${item.description}`),
		minNameScore: role === 'capability' ? 0.5 : 0.75
	};
	let best: { candidate: PlannedModuleCandidate; score: number } | undefined;
	for (const candidate of candidates) {
		const score = scoreModuleCandidate(source, candidate);
		if (score > (best?.score ?? 0)) best = { candidate, score };
	}
	return best?.candidate;
}
