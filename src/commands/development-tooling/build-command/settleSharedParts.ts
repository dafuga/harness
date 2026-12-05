// @harness-uid u_kw7hf3onif
import type { SharedPart } from './settleSharedParts.types';
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Gives the library field its exact sheet name, or marks the part new when no sheet is named. */
function settleLibrary(
	part: SharedPart,
	library: string[],
	existing: string[],
	notes: string[]
) {
	const known = [...library, ...existing];
	const match = (candidate: string) => known.find((l) => same(l, candidate));
	const sheet = part.decision === 'new' ? '' : (match(part.library) ?? match(part.name) ?? '');
	const decision = sheet ? part.decision : 'new';
	if (sheet !== part.library || decision !== part.decision)
		notes.push(part.name + ': library set to ' + (sheet || 'none') + ', decision ' + decision);
	return { ...part, library: sheet, decision };
}
/**
 * Settles the bookkeeping of proposed shared parts that code can decide without a model:
 * a part named like a page section is renamed, repeated parts are merged, library fields are
 * made consistent and users are limited to listed names. Each change is reported in notes.
 */
export function settleSharedParts(
	parts: SharedPart[],
	owners: string[],
	library: string[],
	existing: string[] = []
) {
	const notes: string[] = [],
		kept: SharedPart[] = [];
	for (const proposed of parts) {
		const section = owners.find((o) => same(o, proposed.name));
		const part = { ...proposed, name: section ? section + ' component' : proposed.name.trim() };
		if (section) notes.push(part.name + ': renamed, ' + section + ' is a page section');
		const twin = kept.find((k) => same(k.name, part.name));
		if (twin) twin.usedBy = [...twin.usedBy, ...part.usedBy];
		if (twin) notes.push(part.name + ': merged a repeated row');
		else kept.push(settleLibrary(part, library, existing, notes));
	}
	const names = [...owners, ...kept.map((k) => k.name)];
	for (const part of kept) {
		const users = part.usedBy
			.map((u) => names.find((n) => same(n, u)))
			.filter((u): u is string => Boolean(u) && u !== part.name);
		const usedBy = users.length ? [...new Set(users)] : [owners[0]];
		if (usedBy.join('|') !== part.usedBy.join('|'))
			notes.push(part.name + ': users set to ' + usedBy.join(', '));
		part.usedBy = usedBy;
	}
	return { components: kept, notes };
}
