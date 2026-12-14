import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { VARIANT_CLASS_RE } from './uiWiringSlotMapCards';
import type { ComponentSlot, ComponentSlotMap, DesignView, StateFixtureLike } from './uiWiringSlotMap.types';

const DATE_LABEL_RULES: ReadonlyArray<{ labelRe: RegExp; fieldRe: RegExp }> = [
	{ labelRe: /^(?:last\s+)?(?:updated|modified)$/i, fieldRe: /(?:updated|modified)At$/i },
	{ labelRe: /^(?:created|added)$/i, fieldRe: /(?:created|added)At$/i },
	{ labelRe: /^(?:due|next\s+run|scheduled)$/i, fieldRe: /(?:due|nextRun|scheduled)At$/i },
	{ labelRe: /^(?:last\s+run|last\s+ran)$/i, fieldRe: /(?:lastRun|ran)At$/i },
	{ labelRe: /^(?:requested|asked)$/i, fieldRe: /(?:requested|asked|created)At$/i },
	{ labelRe: /^(?:synced|last\s+sync)$/i, fieldRe: /syncedAt$/i }
];

const PREVIEW_URL_RE = /\/part-previews\/([A-Za-z0-9._-]+\.(?:webp|png|jpe?g))/g;
const IMAGE_FIELD_KEYS = new Set(['url', 'src', 'thumbUrl', 'fullUrl', 'image']);

function dateLabelMismatchIssue(component: string, slot: ComponentSlot): string | null {
	if (slot.kind !== 'date' || !slot.source || slot.source.startsWith('fixed:')) return null;
	const label = slot.label?.trim() || /data-label\s*=\s*["']([^"']+)["']/i.exec(slot.selector)?.[1]?.trim();
	if (!label) return null;
	const rule = DATE_LABEL_RULES.find((r) => r.labelRe.test(label));
	if (!rule) return null;
	const field = slot.source.split('.').pop()?.trim() ?? slot.source;
	if (rule.fieldRe.test(field)) return null;
	return `Slot ${slot.selector} on ${component} labels date as "${label}" but binds "${slot.source}"; relabel the slot to match the field or bind a matching date field`;
}

function stepRecord(cur: unknown, key: string): { found: boolean; value: unknown } {
	if (!cur || typeof cur !== 'object') return { found: false, value: undefined };
	if (Array.isArray(cur)) {
		const idx = Number(key);
		if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return { found: false, value: undefined };
		return { found: true, value: cur[idx] };
	}
	if (!(key in (cur as Record<string, unknown>))) return { found: false, value: undefined };
	return { found: true, value: (cur as Record<string, unknown>)[key] };
}

function resolvePathInRecord(record: Record<string, unknown>, expr: string): { found: boolean; value: unknown } {
	const tokens = expr.match(/[^.[\]]+/g);
	if (!tokens?.length || !(tokens[0] in record)) return { found: false, value: undefined };
	let cur: unknown = record[tokens[0]];
	for (let i = 1; i < tokens.length; i++) {
		const next = stepRecord(cur, tokens[i]);
		if (!next.found) return next;
		cur = next.value;
	}
	return { found: true, value: cur };
}

function isNonEmptyFixtureValue(v: unknown): boolean {
	if (v === null || v === undefined) return false;
	if (typeof v === 'string') return v.trim().length > 0;
	if (Array.isArray(v)) return v.length > 0;
	return true;
}

function resolveSlotTokenInFixtures(component: string, token: string, fixtureProps: Record<string, Record<string, unknown>>) {
	const own = fixtureProps[component];
	if (own) {
		const hit = resolvePathInRecord(own, token);
		if (hit.found) return hit;
	}
	for (const rec of Object.values(fixtureProps)) {
		if (!rec || typeof rec !== 'object') continue;
		const hit = resolvePathInRecord(rec, token);
		if (hit.found) return hit;
	}
	return { found: false, value: undefined };
}

function collectImageRefs(node: unknown, out: Array<{ key: string; url: string }>): void {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const item of node) collectImageRefs(item, out);
		return;
	}
	for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
		if (IMAGE_FIELD_KEYS.has(key) && typeof val === 'string' && val.trim()) {
			if (key === 'url' && /^https?:\/\//i.test(val.trim()) && !/\.(?:webp|png|jpe?g|gif|svg|avif)(?:[?#]|$)/i.test(val.trim())) continue;
			out.push({ key, url: val.trim() });
		}
		else collectImageRefs(val, out);
	}
}

function isExistingImageUrl(url: string, staticRoot: string): boolean {
	if (/^data:image\//i.test(url)) return true;
	return url.startsWith('/') && existsSync(join(staticRoot, url.replace(/^\/+/, '')));
}

export function missingPreviewAssetIssues(states: readonly StateFixtureLike[] | undefined, root = process.cwd()): string[] {
	if (!states?.length) return [];
	const staticRoot = join(root, 'packages', 'hub', 'static');
	const staticDir = join(staticRoot, 'part-previews');
	if (!existsSync(staticDir)) return [];
	const missing = new Set<string>();
	for (const m of JSON.stringify(states).matchAll(PREVIEW_URL_RE)) {
		if (!existsSync(join(staticDir, m[1]))) missing.add(`/part-previews/${m[1]}`);
	}
	const refs: Array<{ key: string; url: string }> = [];
	for (const st of states) if (!st.notApplicable) collectImageRefs(st.fixtureProps, refs);
	for (const { url } of refs) {
		if (!isExistingImageUrl(url, staticRoot)) missing.add(url);
	}
	return [...missing].sort().map((url) => `Fixture references missing image asset "${url}" not found in packages/hub/static (use fixed /part-previews/sample-*.webp fixtures)`);
}

function checkSlotFields(
	map: ComponentSlotMap,
	slot: ComponentSlot,
	usedFields: Set<string>,
	populatedProps: Record<string, Record<string, unknown>> | undefined,
	issues: string[]
): void {
	if (!slot.source || slot.source.startsWith('fixed:')) return;
	for (const field of slot.source.split(/[,·+]/).map((f) => f.trim()).filter(Boolean)) {
		if (usedFields.has(field)) {
			issues.push(`Slot map for ${map.component} maps field "${field}" more than once; each field may appear at most once per card`);
		}
		usedFields.add(field);
		if (!populatedProps || slot.droppedReason || slot.optional || /^(?:loading|loadError|openChatUnavailableReason|unreadable)$/i.test(field)) continue;
		const resolved = resolveSlotTokenInFixtures(map.component, field, populatedProps);
		if (!resolved.found || !isNonEmptyFixtureValue(resolved.value)) {
			issues.push(`Slot ${slot.selector} on ${map.component} maps "${field}" which is missing or empty in populated fixtureProps (fix source field or mark optional: true)`);
		}
	}
}

function checkSlotMapEntry(
	map: ComponentSlotMap,
	hasVariants: boolean,
	populatedProps: Record<string, Record<string, unknown>> | undefined,
	issues: string[]
): void {
	const usedFields = new Set<string>();
	for (const slot of map.slots) {
		if (!slot.source && !slot.droppedReason) {
			issues.push(`Slot ${slot.selector} (${slot.kind}) on ${map.component} must map to a field/fixed text or provide droppedReason`);
		}
		const dateIssue = dateLabelMismatchIssue(map.component, slot);
		if (dateIssue) issues.push(dateIssue);
		checkSlotFields(map, slot, usedFields, populatedProps, issues);
	}
	if (hasVariants && !map.tileVariantField) {
		issues.push(`Slot map for ${map.component} must map tileVariantField because the design uses tile variant classes`);
	}
}

function hasOptionLabel(entry: unknown): boolean {
	if (!entry || typeof entry !== 'object') return false;
	const obj = entry as Record<string, unknown>;
	return (typeof obj.label === 'string' && obj.label.trim().length > 0) || (typeof obj.text === 'string' && obj.text.trim().length > 0);
}

function checkComponentOptions(stateName: string, comp: string, props: unknown, issues: string[]): void {
	const opts = props && typeof props === 'object' ? (props as Record<string, unknown>).options : undefined;
	if (!Array.isArray(opts)) return;
	opts.forEach((entry, idx) => {
		if (!hasOptionLabel(entry)) {
			issues.push(`State "${stateName}" component "${comp}" prop "options"[${idx}] must have a non-empty string "label" (found unlabelled or nested record)`);
		}
	});
}

function checkStateOptionsLabels(states: readonly StateFixtureLike[] | undefined, issues: string[]): void {
	for (const st of states ?? []) {
		if (st.notApplicable || !st.fixtureProps) continue;
		for (const [comp, props] of Object.entries(st.fixtureProps)) {
			checkComponentOptions(st.name, comp, props, issues);
		}
	}
}

function hasUnfixedPreviewSlot(slotMaps: readonly ComponentSlotMap[]): boolean {
	return slotMaps.some((m) => m.slots.some((s) => s.kind === 'preview' && !s.droppedReason && (!s.source || !s.source.startsWith('fixed:'))));
}

export function slotMapIssues(
	slotMaps: readonly ComponentSlotMap[],
	design: readonly DesignView[],
	states?: readonly StateFixtureLike[],
	root = process.cwd()
): string[] {
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html ?? '';
	const hasVariants = VARIANT_CLASS_RE.test(html);
	const populatedProps = states?.find((s) => s.name === 'populated' && !s.notApplicable)?.fixtureProps;
	const issues: string[] = [...missingPreviewAssetIssues(states, root)];
	for (const map of slotMaps) checkSlotMapEntry(map, hasVariants, populatedProps, issues);
	if (hasUnfixedPreviewSlot(slotMaps) && populatedProps) {
		const popRefs: Array<{ key: string; url: string }> = [];
		collectImageRefs(populatedProps, popRefs);
		const staticRoot = join(root, 'packages', 'hub', 'static');
		if (!popRefs.some(({ url }) => isExistingImageUrl(url, staticRoot))) {
			issues.push('Populated fixtureProps must include at least one existing preview image (e.g. /part-previews/sample-page-thumb.webp) when the plan has a preview slot');
		}
	}
	checkStateOptionsLabels(states, issues);
	return [...new Set(issues)];
}

export function slotMapPromptSection(slotMaps: readonly ComponentSlotMap[] | undefined): string {
	if (!slotMaps?.length) return '';
	const lines = [
		'Component slot map (exact field-to-slot truth shared by builder and eye-review judge; each field at most once per card; flexible text children MUST set min-width: 0 and overflow-wrap: anywhere, meta lines MUST set flex-wrap: wrap, combine meta pairs using the Svelte expression {" · "} (so visible text is always "A · B", never trimmed to "A· B"), keep at least 12px vertical gap between the meta line and the card title (at 390px too), and nothing may overflow past a card\'s inner edge at 390px phone width; for ALL status badges/dots use an explicit map per known value—green ONLY for approved/done/ready/active/running, red for denied/failed/blocked/error, amber for pending/waiting/queued, neutral grey for expired/idle/paused/cancelled and EVERY unknown value, always rendering the real status text, NEVER a two-way ternary):'
	];
	for (const map of slotMaps) {
		const variant = map.tileVariantField ? ` | tile variant by: ${map.tileVariantField}` : '';
		lines.push(`- ${map.component} (${map.containerSelector}${variant}):`);
		for (const s of map.slots) {
			if (s.droppedReason) lines.push(`  * ${s.selector} [${s.kind}]: OMIT (${s.droppedReason})`);
			else {
				const fmt = s.formatter ? ` format=${s.formatter}` : '';
				const emp = s.emptyText ? ` empty="${s.emptyText}"` : s.kind === 'chip' ? ' empty=omit' : '';
				lines.push(`  * ${s.selector} [${s.kind}] -> ${s.source}${fmt}${emp}`);
			}
		}
	}
	return lines.join('\n');
}
