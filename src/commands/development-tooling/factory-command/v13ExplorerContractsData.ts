import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExplorerGalleryState } from '../../../../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import { toPlainWords } from './v12ExplorerCatalog';
import type { V13ContractRow } from './v13ExplorerDetailData.types';

function parsePropsFromTypesFile(
	typesContent: string,
	componentName: string
): { inputs: V13ContractRow[]; outputs: V13ContractRow[]; undescribedCount: number } {
	const inputs: V13ContractRow[] = [];
	const outputs: V13ContractRow[] = [];
	let undescribedCount = 0;
	const ifaceRe = new RegExp(`(?:export\\s+)?(?:interface|type)\\s+${componentName}Props\\s*(?:=\\s*)?\\{([\\s\\S]*?)\\}`, 'm');
	const m = ifaceRe.exec(typesContent);
	if (!m) return { inputs, outputs, undescribedCount };
	let pendingDoc = '';
	for (const rawLine of m[1]!.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) { pendingDoc = ''; continue; }
		if (line.startsWith('/**') || line.startsWith('*') || line.startsWith('//')) {
			const cleaned = line.replace(/^\/\*\*?|\*\/$|\*|^\/\//g, '').trim();
			if (cleaned) pendingDoc = pendingDoc ? `${pendingDoc} ${cleaned}` : cleaned;
			continue;
		}
		const propMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\??\s*:\s*(.+?);?$/.exec(line);
		if (!propMatch) continue;
		const name = propMatch[1]!;
		const type = propMatch[2]!.replace(/;\s*$/, '').trim() || 'unknown';
		const description = pendingDoc || 'not described';
		if (!pendingDoc) undescribedCount += 1;
		pendingDoc = '';
		const row: V13ContractRow = { name, type, description };
		if (type.includes('=>') || name.startsWith('on')) outputs.push(row);
		else inputs.push(row);
	}
	return { inputs, outputs, undescribedCount };
}

function parsePropsFromSvelteDestructure(
	svelteContent: string
): { inputs: V13ContractRow[]; outputs: V13ContractRow[]; undescribedCount: number } {
	const inputs: V13ContractRow[] = [];
	const outputs: V13ContractRow[] = [];
	let undescribedCount = 0;
	const propsMatch = /let\s*\{([\s\S]*?)\}\s*(?::[^=]+)?=\s*\$props\(\)/.exec(svelteContent);
	if (!propsMatch) return { inputs, outputs, undescribedCount };
	for (const part of propsMatch[1]!.split(',')) {
		const cleaned = part.trim().split('=')[0]?.trim().split(':')[0]?.trim() ?? '';
		if (!cleaned || cleaned.startsWith('...')) continue;
		undescribedCount += 1;
		const isHandler = /^on[A-Z]|Scope$|Chat$|Phone$|OfStaff$|^account$|^close$/.test(cleaned);
		const row: V13ContractRow = {
			name: cleaned,
			type: isHandler ? '() => void' : 'unknown',
			description: 'not described'
		};
		if (isHandler) outputs.push(row);
		else inputs.push(row);
	}
	return { inputs, outputs, undescribedCount };
}

/** Parse real props (`inputs` + callback `outputs`) from a component's committed `*.types.ts` or `$props()`. */
export function parseComponentContractFromReceipt(
	files: Array<{ path: string; content: string }>,
	componentName: string,
	root?: string
): { inputs: V13ContractRow[]; outputs: V13ContractRow[]; undescribedCount: number } {
	let typesContent = files.find((f) => f.path.endsWith(`/${componentName}.types.ts`))?.content ?? '';
	if (!typesContent && root) {
		const diskPath = join(root, 'packages/reports/src/built/components', `${componentName}.types.ts`);
		if (existsSync(diskPath)) typesContent = readFileSync(diskPath, 'utf8');
	}
	const fromTypes = typesContent
		? parsePropsFromTypesFile(typesContent, componentName)
		: { inputs: [], outputs: [], undescribedCount: 0 };
	if (fromTypes.inputs.length > 0 || fromTypes.outputs.length > 0) return fromTypes;
	const svelteContent = files.find((f) => f.path.endsWith(`/${componentName}.svelte`))?.content ?? '';
	return parsePropsFromSvelteDestructure(svelteContent);
}

/** Extract real outputs, errors, inputs, states, and composition from a page/component pin. */
export function readV13PartContractFromPin(root: string, pageKey: string): {
	inputs: V13ContractRow[];
	outputs: V13ContractRow[];
	errors: unknown[];
	states: Array<ExplorerGalleryState & { name: string; type: string; coverage: string; description: string }>;
	composition: { level: string; uses: string[] };
} {
	const pinPath = join(root, 'output/ember/opus/pins', `${pageKey}.input.json`);
	const fallbackState = { id: 'populated', name: 'populated', title: 'Populated', type: 'state', coverage: 'recorded', description: 'Populated state' };
	if (!existsSync(pinPath)) {
		return { inputs: [], outputs: [], errors: [], states: [fallbackState], composition: { level: 'page', uses: [] } };
	}
	const raw = JSON.parse(readFileSync(pinPath, 'utf8'));
	const plan = raw.approvedPlan ?? raw;
	const uw = plan.uiWiring ?? {};
	const states = (uw.states ?? [])
		.filter((s: any) => s?.name && !s.notApplicable)
		.map((s: any) => ({
			id: String(s.name),
			name: String(s.name),
			title: toPlainWords(String(s.name)),
			type: 'state',
			coverage: 'recorded',
			description: String(s.shows ?? s.description ?? `${toPlainWords(String(s.name))} state`).trim() || 'not described'
		}));
	const bindings: any[] = uw.bindings ?? [];
	const inputs: V13ContractRow[] = bindings
		.filter((b) => b.kind === 'field' && b.prop)
		.map((b) => ({
			name: String(b.prop),
			type: String(b.type ?? (b.factory === 'route' ? 'string' : 'object')),
			description: String(b.description ?? (b.factory ? `Bound from ${b.factory}` : 'not described'))
		}));
	const outputs: V13ContractRow[] = bindings
		.filter((b) => (b.kind === 'action' || b.kind === 'route') && b.prop)
		.map((b) => ({
			name: String(b.prop),
			type: b.kind === 'route' ? 'route' : 'action',
			description: String(b.route ? `Navigates to ${b.route}` : b.factory ? `Invokes ${b.factory}` : 'not described')
		}));
	const rawParts: unknown[] = Array.isArray(plan.parts) ? plan.parts : Array.isArray(raw.parts) ? raw.parts : [];
	const uses = [...new Set(rawParts.map((p) => (p && typeof p === 'object' && 'name' in p ? String((p as { name?: unknown }).name ?? '') : String(p ?? ''))).filter((n) => n && n !== pageKey))];
	const level = pageKey.endsWith('Page') || !pageKey.endsWith('Card') ? 'page' : 'component';
	return {
		inputs,
		outputs,
		errors: (plan.errors ?? uw.errors ?? []) as unknown[],
		states: states.length ? states : [fallbackState],
		composition: { level, uses }
	};
}

const CROPPED_THUMB_RE = /(?:^|\/)[^/]*-thumb\.(?:webp|png|jpe?g)$|\/thumbs?\//i;
const CROPPED_FACTORY_FULL_RE = /\/part-previews\/[^/]+-full\.(?:webp|png|jpe?g)$/i;

function checkDetailPreviewUrl(scope: string, url: unknown, isFactory: boolean, errors: string[]): void {
	if (typeof url !== 'string' || !url.trim()) return;
	if (CROPPED_THUMB_RE.test(url)) {
		errors.push(`${scope}: cropped thumbnail URL forbidden on detail page (${url})`);
	}
	if (isFactory && CROPPED_FACTORY_FULL_RE.test(url)) {
		errors.push(`${scope}: cropped factory preview URL forbidden on detail page (${url}); use uncropped -sheet.webp`);
	}
}

function checkDetailPreviews(scope: string, item: Record<string, any>, isFactory: boolean, errors: string[]): void {
	checkDetailPreviewUrl(`${scope}.preview.thumbUrl`, item.preview?.thumbUrl, isFactory, errors);
	checkDetailPreviewUrl(`${scope}.preview.fullUrl`, item.preview?.fullUrl, isFactory, errors);
	checkDetailPreviewUrl(`${scope}.screenshots.recorded.thumbUrl`, item.screenshots?.recorded?.thumbUrl, isFactory, errors);
	const seenByState = new Map<string, Map<string, string>>();
	for (const g of item.gallery ?? []) {
		if (g?.missing) continue;
		checkDetailPreviewUrl(`${scope}.gallery.${g.id ?? 'item'}`, g.url, false, errors);
		const url = typeof g.url === 'string' ? g.url.trim() : '';
		const state = String(g.state ?? '');
		const device = String(g.device ?? '');
		if (!url || !state || !device) continue;
		const map = seenByState.get(state) ?? new Map<string, string>();
		const prevDevice = map.get(url);
		if (prevDevice && prevDevice !== device) {
			errors.push(`${scope}.gallery.${state}: ${device} reuses ${prevDevice} image (${url}); use distinct per-viewport captures or omit missing sizes`);
		}
		map.set(url, device);
		seenByState.set(state, map);
	}
}

/** Hard data gate: no empty `name`, `type`, `step`, or `label` field and no cropped thumbnail in any detail record. */
export function validateV13DetailData(input: {
	pages?: Array<Record<string, any>>;
	components?: Array<Record<string, any>>;
	factories?: Array<Record<string, any>>;
}): string[] {
	const errors: string[] = [];
	const checkRows = (scope: string, rows: any[] | undefined, reqFields: string[]) => {
		for (const row of rows ?? []) {
			for (const field of reqFields) {
				const v = row?.[field];
				if (typeof v !== 'string' || !v.trim()) errors.push(`${scope}: empty "${field}" in ${JSON.stringify(row)}`);
			}
		}
	};
	for (const p of input.pages ?? []) {
		if (!String(p.title ?? p.name ?? '').trim()) errors.push(`page ${p.id}: empty title/name`);
		checkRows(`page:${p.id}.inputs`, p.inputs, ['name', 'type', 'description']);
		checkRows(`page:${p.id}.outputs`, p.outputs, ['name', 'type', 'description']);
		checkRows(`page:${p.id}.states`, p.states, ['name', 'title']);
		checkDetailPreviews(`page:${p.id}`, p, false, errors);
	}
	for (const c of input.components ?? []) {
		if (!String(c.title ?? c.name ?? '').trim()) errors.push(`component ${c.id}: empty title/name`);
		checkRows(`component:${c.id}.inputs`, c.inputs, ['name', 'type', 'description']);
		checkRows(`component:${c.id}.outputs`, c.outputs, ['name', 'type', 'description']);
		checkRows(`component:${c.id}.states`, c.states, ['name', 'title']);
		checkDetailPreviews(`component:${c.id}`, c, false, errors);
	}
	for (const f of input.factories ?? []) {
		if (!String(f.name ?? '').trim()) errors.push(`factory ${f.id}: empty name`);
		checkRows(`factory:${f.id}.steps`, f.steps, ['name', 'step', 'apiRequest', 'placement']);
		checkDetailPreviews(`factory:${f.id}`, f, true, errors);
	}
	return errors;
}
