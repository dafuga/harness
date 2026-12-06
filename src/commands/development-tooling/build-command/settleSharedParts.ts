// @harness-uid u_kw7hf3onif
import type { SharedPart } from './settleSharedParts.types';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const compact = (name: string) => name.replace(/[\s_-]+/g, '').toLowerCase();

/** Generic style-based button names that are already matched by style, never by label. */
const styleButtonNames = new Set([
	'actionbutton',
	'iconbutton',
	'textbutton',
	'primarybutton',
	'secondarybutton',
	'compactbutton',
	'labelediconbutton',
	'selectfieldbutton',
	'togglebutton',
	'splitbutton'
]);

const isPascalButtonName = (name: string) => /^[A-Z][A-Za-z0-9]+Button$/.test(name.trim());

/** Pure: normalize a label/domain-named button to a style-based ActionButton or IconButton variant. */
export function normalizeButtonName(part: SharedPart): string {
	const trimmed = part.name.trim();
	if (!isPascalButtonName(trimmed) || styleButtonNames.has(compact(trimmed))) return trimmed;
	if (part.decision === 'reuse' && styleButtonNames.has(compact(part.library))) return trimmed;
	const iconOnly = /\bicon[- ]only\b/i.test(part.description) || /IconButton$/i.test(trimmed);
	return iconOnly ? 'IconButton' : 'ActionButton';
}

/** Gives the library field its exact sheet name, or marks the part new when no sheet is named. */
function settleLibrary(part: SharedPart, library: string[], notes: string[]) {
	const sheet = part.decision === 'new' ? '' : (library.find((l) => same(l, part.library)) ?? '');
	const decision = sheet ? part.decision : 'new';
	if (sheet !== part.library || decision !== part.decision)
		notes.push(part.name + ': library set to ' + (sheet || 'none') + ', decision ' + decision);
	return { ...part, library: sheet, decision };
}

function normalizeProposed(
	proposed: SharedPart,
	owners: string[],
	notes: string[],
	renamed: Map<string, string>
): SharedPart {
	const original = proposed.name.trim();
	const section = owners.find((o) => same(o, original));
	let name = section ? section + ' component' : original;
	if (section) notes.push(name + ': renamed, ' + section + ' is a page section');
	const buttonName = normalizeButtonName({ ...proposed, name });
	const normalizedButton = buttonName !== name;
	if (normalizedButton) {
		notes.push(name + ': normalized label-named button to ' + buttonName);
		renamed.set(original.toLowerCase(), buttonName);
		name = buttonName;
	}
	const dropLabelLib =
		normalizedButton &&
		proposed.library &&
		isPascalButtonName(proposed.library) &&
		!styleButtonNames.has(compact(proposed.library));
	return {
		...proposed,
		name,
		...(dropLabelLib ? { library: '', decision: 'new' as const } : {})
	};
}

function mergeDescriptions(existing: string, incoming: string): string {
	if (!incoming || existing.toLowerCase().includes(incoming.toLowerCase())) return existing;
	const sep = existing.endsWith('.') ? ' ' : '. ';
	return `${existing}${sep}${incoming}`;
}

/**
 * Settles the bookkeeping of proposed shared parts that code can decide without a model:
 * a part named like a page section is renamed, label-named buttons are normalized to
 * style-based ActionButton/IconButton variants, repeated parts are merged, library fields are
 * made consistent and users are limited to listed names. Each change is reported in notes.
 */
export function settleSharedParts(parts: SharedPart[], owners: string[], library: string[]) {
	const notes: string[] = [];
	const kept: SharedPart[] = [];
	const renamed = new Map<string, string>();
	for (const proposed of parts) {
		const part = normalizeProposed(proposed, owners, notes, renamed);
		const twin = kept.find((k) => same(k.name, part.name));
		if (twin) {
			twin.usedBy = [...twin.usedBy, ...part.usedBy];
			twin.description = mergeDescriptions(twin.description, part.description);
			notes.push(part.name + ': merged a repeated row');
		} else {
			kept.push(settleLibrary(part, library, notes));
		}
	}
	const names = [...owners, ...kept.map((k) => k.name)];
	for (const part of kept) {
		const users = part.usedBy
			.map((u) => renamed.get(u.trim().toLowerCase()) ?? u)
			.map((u) => names.find((n) => same(n, u)))
			.filter((u): u is string => Boolean(u) && u !== part.name);
		const usedBy = users.length ? [...new Set(users)] : [owners[0]];
		if (usedBy.join('|') !== part.usedBy.join('|'))
			notes.push(part.name + ': users set to ' + usedBy.join(', '));
		part.usedBy = usedBy;
	}
	return { components: kept, notes };
}
