// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { readAppSettings } from './buildAppSettings';
import { normalizeName, parseRegistryFile, singularName } from './componentRegistry';
import { registryConfig } from './componentRegistryConfig';
import type { Elements, RenderedItem } from './designCropCandidates.types';
import { controlKind } from './oversizedParts';
import { inferElementRole } from './sharedLibraryRoles';
import type {
	SharedLibraryEntry,
	SharedLibraryMatch,
	SharedPrimitiveRole
} from './sharedLibraryCatalog.types';

const roleRules: [SharedPrimitiveRole, RegExp][] = [
	['card-frame', /^(?:content)?cardframe$/],
	['dialog-frame', /^dialogframe$/],
	['action-button', /^(?:actionbutton|textbutton|primaryactionbutton|continuebutton)$/],
	['labeled-icon-button', /^labelediconbutton$/],
	['icon-button', /^(?:iconbutton|icononlyclosebutton|closeiconbutton)$/],
	['textarea', /^(?:answer)?textarea$/],
	['text-input', /^(?:textinput|addresstextinput|messagetextfield)$/],
	['select-field', /^selectfield(?:button)?$/],
	['status-badge', /^statusbadge$/],
	['status-chip', /^(?:statuschip|statusfilterchip|flowstepchip)$/],
	['detail-row', /^detailrow$/],
	['label-value-pair', /^(?:labelvaluepair|labelandvaluepair)$/],
	['progress-bar', /^progressbar$/],
	['item-list', /^(?:itemlist|detailslist)$/],
	['message-bubble', /^(?:chat)?messagebubble$/],
	['segmented-control', /^segmented(?:control|choice)$/]
];

const rolePreference: Record<SharedPrimitiveRole, string[]> = {
	'card-frame': ['CardFrame'],
	'dialog-frame': ['DialogFrame'],
	'action-button': ['ActionButton', 'TextButton'],
	'labeled-icon-button': ['LabeledIconButton', 'ActionButton', 'TextButton'],
	'icon-button': ['IconButton', 'IconOnlyCloseButton', 'CloseIconButton'],
	'text-input': ['TextInput'],
	textarea: ['AnswerTextarea', 'TextInput'],
	'select-field': ['SelectFieldButton', 'TextInput'],
	'status-badge': ['StatusBadge', 'StatusChip'],
	'status-chip': ['StatusChip', 'StatusBadge'],
	'detail-row': ['DetailRow', 'LabelValuePair'],
	'label-value-pair': ['LabelValuePair', 'DetailRow'],
	'progress-bar': ['ProgressBar'],
	'item-list': ['ItemList', 'DetailsList'],
	'message-bubble': ['MessageBubble'],
	'segmented-control': ['SegmentedChoice', 'SegmentedControl']
};

/** Pure: infers canonical primitive roles from a library component's name and aliases. */
export function inferEntryRoles(name: string, aliases: string[] = []): SharedPrimitiveRole[] {
	const keys = [name, ...aliases].map(normalizeName).filter(Boolean);
	const roles: SharedPrimitiveRole[] = [];
	for (const [role, pattern] of roleRules) {
		if (keys.some((key) => pattern.test(key))) roles.push(role);
	}
	return roles;
}

function mergeEntry(map: Map<string, SharedLibraryEntry>, next: SharedLibraryEntry) {
	const key = normalizeName(next.name);
	if (!key) return;
	const cur = map.get(key);
	if (!cur) {
		map.set(key, { ...next, roles: inferEntryRoles(next.name, next.aliases) });
		return;
	}
	const aliases = [...new Set([...cur.aliases, ...next.aliases])];
	cur.aliases = aliases;
	cur.target = cur.target ?? next.target;
	cur.status = cur.status ?? next.status;
	cur.roles = inferEntryRoles(cur.name, aliases);
}

async function readRegistryEntries(root: string, map: Map<string, SharedLibraryEntry>) {
	const buildText = await readFile(join(root, 'harness.build.json'), 'utf8').catch(() => undefined);
	const config = registryConfig(buildText);
	const file = config?.file ?? 'harness.build.registry.json';
	const text = await readFile(join(root, file), 'utf8').catch(() => undefined);
	for (const row of parseRegistryFile(text)) {
		if (row.status === 'FAIL') continue;
		mergeEntry(map, {
			name: row.component,
			aliases: row.aliases ?? [],
			roles: [],
			target: row.target,
			status: row.status
		});
	}
}

async function readPrimitiveFiles(root: string, map: Map<string, SharedLibraryEntry>) {
	const pkg = readAppSettings(root).package ?? 'packages/hub';
	const relDir = posix.join(pkg === '.' ? '' : pkg, 'src/components/shared-primitives');
	const files = await readdir(join(root, relDir)).catch(() => [] as string[]);
	for (const file of files) {
		if (!/^[A-Z][A-Za-z0-9]*\.svelte$/.test(file) || /Styles\.svelte$/.test(file)) continue;
		const name = file.slice(0, -'.svelte'.length);
		mergeEntry(map, {
			name,
			aliases: [],
			roles: [],
			target: posix.join(relDir, file),
			status: 'EXISTING'
		});
	}
}

/**
 * Discovers reusable shared components from the registry file, the package's shared-primitives
 * folder, and any approved design-library sheets so reuse matching works independently of models.
 */
export async function discoverSharedLibrary(
	root: string,
	designLibraryNames: string[] = []
): Promise<SharedLibraryEntry[]> {
	const map = new Map<string, SharedLibraryEntry>();
	await readRegistryEntries(root, map);
	await readPrimitiveFiles(root, map);
	for (const name of designLibraryNames) {
		mergeEntry(map, { name, aliases: [], roles: [] });
	}
	return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function matchByName(
	names: string[],
	catalog: SharedLibraryEntry[]
): SharedLibraryEntry | undefined {
	const wanted = names.map(normalizeName).filter(Boolean);
	const singular = wanted.map(singularName);
	return catalog.find((entry) => {
		const keys = [entry.name, ...entry.aliases].map(normalizeName);
		return (
			wanted.some((w) => keys.includes(w)) ||
			singular.some((s) => keys.some((k) => singularName(k) === s))
		);
	});
}

function pickByRole(role: SharedPrimitiveRole, catalog: SharedLibraryEntry[], el?: RenderedItem) {
	const isClose =
		role === 'icon-button' && Boolean(el && /close|dismiss/i.test(`${el.label} ${el.text}`));
	const preferred = isClose
		? ['IconOnlyCloseButton', 'CloseIconButton', 'IconButton']
		: (rolePreference[role] ?? []);
	for (const name of preferred) {
		const hit = catalog.find((entry) => normalizeName(entry.name) === normalizeName(name));
		if (hit) return hit;
	}
	return catalog.find((entry) => entry.roles.includes(role));
}

function roleDecision(role: SharedPrimitiveRole, entry: SharedLibraryEntry, el: RenderedItem) {
	if (role === 'icon-button' && /close/i.test(entry.name)) {
		return /close|dismiss/i.test(`${el.label} ${el.text}`) ? 'reuse' : 'adapt';
	}
	if (role === 'text-input' && controlKind(el) !== 'input') return 'adapt';
	if (role === 'labeled-icon-button' && entry.name !== 'LabeledIconButton') return 'adapt';
	return 'reuse';
}

/** Pure: deterministically matches a shared part against the project's shared library catalog. */
export function matchSharedLibrary(
	part: { name: string; library?: string },
	el: RenderedItem | undefined,
	elements: Elements,
	catalog: SharedLibraryEntry[]
): SharedLibraryMatch | undefined {
	if (!catalog.length) return undefined;
	const direct = matchByName([part.library ?? '', part.name], catalog);
	if (direct)
		return { library: direct.name, decision: 'reuse', reason: `name match ${direct.name}` };
	if (!el) return undefined;
	const role = inferElementRole(part.name, el, elements);
	if (!role) return undefined;
	const entry = pickByRole(role, catalog, el);
	if (!entry) return undefined;
	const decision = roleDecision(role, entry, el);
	return { library: entry.name, decision, reason: `role ${role} -> ${entry.name}` };
}

const ACTION_BUTTON_ROLES: SharedPrimitiveRole[] = ['action-button', 'labeled-icon-button'];

/** Pure: true when partName and designMatch share an action-button catalog preference (e.g. ActionButton -> TextButton). */
export function isCatalogActionButtonMatch(partName: string, designMatch: string): boolean {
	const target = normalizeName(designMatch);
	if (!target) return false;
	return inferEntryRoles(partName).some(
		(role) =>
			ACTION_BUTTON_ROLES.includes(role) &&
			(rolePreference[role] ?? []).some((pref) => normalizeName(pref) === target)
	);
}

/** Pure: false when a rendered element resolves to a non-action-button role (e.g. segmented-control). */
export function isActionButtonElementMatch(
	partName: string,
	elementIds: string[],
	elements: Elements
): boolean {
	if (elementIds.length !== 1) return true;
	const el = elements.find((item) => item.id === elementIds[0]);
	if (!el) return true;
	const role = inferElementRole(partName, el, elements);
	return !role || ACTION_BUTTON_ROLES.includes(role);
}
