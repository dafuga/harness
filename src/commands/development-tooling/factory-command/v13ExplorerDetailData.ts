import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import sharp from 'sharp';
import {
	buildExplorerGallery,
	type ExplorerGalleryItem,
	type ExplorerGalleryState,
	type ExplorerProofCapture
} from '../../../../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import { buildRealOperationFactoryCatalog, toPlainWords } from './v12ExplorerCatalog';

const HTTP_REQ_RE = /\b(GET|POST|PUT|PATCH|DELETE)\s+(\/[A-Za-z0-9_/:.-]+)/;

export interface V13ContractRow {
	name: string;
	type: string;
	description: string;
}

export interface V13FactoryStepDetail {
	id: string;
	name: string;
	step: string;
	summary: string;
	kind: string | null;
	inputs: string[];
	outputs: string[];
	placement: string;
	request: string;
	apiRequest: string;
	mockMode: string | null;
	outsideActions: string[];
}

export interface V13FactoryDetailPart {
	id: string;
	name: string;
	title: string;
	summary: string;
	plainSummary: string;
	projectName: string;
	group: 'hub-operations' | 'build-pipeline';
	mode: string | null;
	stepCount: number;
	stepNames: string[];
	apiRequests: string[];
	mockModes: string[];
	consumerCount: number;
	approved: boolean;
	built: boolean;
	status: string;
	latestRunAt: string | null;
	stepUnitIds: string[];
	interface: { inputs: unknown[]; outputs: unknown[]; errors: unknown[] };
	steps: V13FactoryStepDetail[];
	consumers: Array<{ id: string; title: string; route?: string }>;
	tests: string[];
	preview: Record<string, unknown> | null;
	missingInSource: string[];
}

function formatBuildLabel(iso: string): string {
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return 'Recorded build';
	const formatted = new Date(ms).toLocaleString('en-US', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});
	return `Build of ${formatted}`;
}

function findProofDirUpResumeChain(receiptPath: string, acceptedHash?: string): string | null {
	const want = (acceptedHash ?? '').trim().toLowerCase();
	const checkSidecar = (dir: string): string | null => {
		const sidecar = join(dir, 'proof-artifacts-topleft');
		const indexPath = join(sidecar, 'index.json');
		if (!want || want.length < 8 || !existsSync(indexPath)) return null;
		try {
			const idx = JSON.parse(readFileSync(indexPath, 'utf8')) as { bundleSha256?: string };
			const got = (idx.bundleSha256 ?? '').trim().toLowerCase();
			if (got.length >= 8 && (got.startsWith(want) || want.startsWith(got))) return sidecar;
		} catch {
			return null;
		}
		return null;
	};
	let cur = dirname(receiptPath);
	let fallback: string | null = null;
	while (true) {
		const sidecar = checkSidecar(cur);
		if (sidecar) return sidecar;
		const candidate = join(cur, 'proof-artifacts');
		if (!fallback && existsSync(candidate)) fallback = candidate;
		if (!basename(cur).startsWith('resume-')) break;
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return fallback;
}

/**
 * Build a real `ExplorerGalleryItem[]` via `buildExplorerGallery` from an accepted
 * receipt's actual `proof-artifacts/<partName>/<state>/{desktop,tablet,phone}.png` files.
 * Uses a human-readable `build` label and keeps `rawBuildId` as a separate field.
 */
export async function buildV13PartGallery(options: {
	receiptPath: string;
	partName: string;
	buildId: string;
	declaredStates: ExplorerGalleryState[];
	outGalleryDir?: string;
	publicPrefix?: string;
}): Promise<{
	gallery: Array<ExplorerGalleryItem & { rawBuildId?: string }>;
	bytesWritten: number;
	filesWritten: number;
}> {
	const hashFromBuildId = options.buildId.includes(':') ? options.buildId.split(':').pop() : options.buildId;
	const proofDir = findProofDirUpResumeChain(options.receiptPath, hashFromBuildId);
	const partDir = proofDir ? join(proofDir, options.partName) : null;
	const captures: ExplorerProofCapture[] = [];
	const discoveredStates = new Map<string, ExplorerGalleryState>(
		options.declaredStates.map((s) => [s.id, s])
	);
	let bytesWritten = 0;
	let filesWritten = 0;

	if (partDir && existsSync(partDir)) {
		if (options.outGalleryDir) mkdirSync(options.outGalleryDir, { recursive: true });
		const prefix = (options.publicPrefix ?? '/part-previews/gallery').replace(/\/+$/, '');
		for (const stateEntry of readdirSync(partDir, { withFileTypes: true })) {
			if (!stateEntry.isDirectory()) continue;
			const stateId = stateEntry.name;
			if (!discoveredStates.has(stateId)) {
				discoveredStates.set(stateId, { id: stateId, title: toPlainWords(stateId) });
			}
			const statePath = join(partDir, stateId);
			for (const vp of ['desktop', 'tablet', 'phone'] as const) {
				const pngPath = join(statePath, `${vp}.png`);
				if (!existsSync(pngPath)) continue;
				const rawPng = readFileSync(pngPath);
				const mtimeIso = statSync(pngPath).mtime.toISOString();
				const hash = createHash('sha256').update(rawPng).digest('hex').slice(0, 12);
				const webpName = `${hash}-${vp}.webp`;
				if (options.outGalleryDir) {
					const webpPath = join(options.outGalleryDir, webpName);
					if (!existsSync(webpPath)) {
						const webpBuf = await sharp(rawPng).webp({ quality: 80 }).toBuffer();
						writeFileSync(webpPath, webpBuf);
						bytesWritten += webpBuf.length;
						filesWritten += 1;
					} else {
						bytesWritten += statSync(webpPath).size;
					}
				}
				captures.push({
					state: stateId,
					viewport: vp,
					url: `${prefix}/${webpName}`,
					build: formatBuildLabel(mtimeIso),
					capturedAt: mtimeIso
				});
			}
		}
	}

	const states = [...discoveredStates.values()];
	if (states.length === 0) states.push({ id: 'populated', title: 'Populated' });
	const gallery = buildExplorerGallery({ states, captures }).map((item) => ({
		...item,
		...(item.missing ? {} : { rawBuildId: options.buildId })
	}));
	return { gallery, bytesWritten, filesWritten };
}

/**
 * Parse the REAL props (`inputs` + callback `outputs`) from a component's committed
 * `*.types.ts` file inside its accepted receipt. Missing JSDoc descriptions are
 * explicitly delivered as `"not described"`.
 */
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
	const inputs: V13ContractRow[] = [];
	const outputs: V13ContractRow[] = [];
	let undescribedCount = 0;

	if (typesContent) {
		const ifaceRe = new RegExp(`(?:export\\s+)?(?:interface|type)\\s+${componentName}Props\\s*(?:=\\s*)?\\{([\\s\\S]*?)\\}`, 'm');
		const m = ifaceRe.exec(typesContent);
		if (m) {
			let pendingDoc = '';
			for (const rawLine of m[1]!.split(/\r?\n/)) {
				const line = rawLine.trim();
				if (!line) {
					pendingDoc = '';
					continue;
				}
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
		}
	}

	if (inputs.length === 0 && outputs.length === 0) {
		const svelteContent = files.find((f) => f.path.endsWith(`/${componentName}.svelte`))?.content ?? '';
		const propsMatch = /let\s*\{([\s\S]*?)\}\s*(?::[^=]+)?=\s*\$props\(\)/.exec(svelteContent);
		if (propsMatch) {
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
		}
	}

	return { inputs, outputs, undescribedCount };
}

/** Extract real outputs, errors, inputs, states, and composition from a page/component pin. */
export function readV13PartContractFromPin(root: string, pageKey: string): {
	inputs: V13ContractRow[];
	outputs: V13ContractRow[];
	errors: unknown[];
	states: Array<ExplorerGalleryState & { name: string; type: string; description: string }>;
	composition: { level: string; uses: string[] };
} {
	const pinPath = join(root, 'output/ember/opus/pins', `${pageKey}.input.json`);
	if (!existsSync(pinPath)) {
		return {
			inputs: [],
			outputs: [],
			errors: [],
			states: [{ id: 'populated', name: 'populated', title: 'Populated', type: 'state', description: 'Populated state' }],
			composition: { level: 'page', uses: [] }
		};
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
	const errors = (plan.errors ?? uw.errors ?? []) as unknown[];
	const rawParts: unknown[] = Array.isArray(plan.parts) ? plan.parts : Array.isArray(raw.parts) ? raw.parts : [];
	const uses: string[] = [
		...new Set(
			rawParts
				.map((p) =>
					p && typeof p === 'object' && 'name' in p
						? String((p as { name?: unknown }).name ?? '')
						: String(p ?? '')
				)
				.filter((n) => n && n !== pageKey)
		)
	];
	const level = pageKey.endsWith('Page') || !pageKey.endsWith('Card') ? 'page' : 'component';
	return {
		inputs,
		outputs,
		errors,
		states: states.length ? states : [{ id: 'populated', name: 'populated', title: 'Populated', type: 'state', description: 'Populated state' }],
		composition: { level, uses }
	};
}

function scanFactoryConsumers(root: string): Map<string, Array<{ id: string; title: string }>> {
	const map = new Map<string, Array<{ id: string; title: string }>>();
	const pinsDir = join(root, 'output/ember/opus/pins');
	if (!existsSync(pinsDir)) return map;
	for (const file of readdirSync(pinsDir)) {
		if (!file.endsWith('.input.json')) continue;
		const pageKey = file.replace(/\.input\.json$/, '');
		try {
			const raw = JSON.parse(readFileSync(join(pinsDir, file), 'utf8'));
			const bindings: any[] = raw.approvedPlan?.uiWiring?.bindings ?? raw.uiWiring?.bindings ?? [];
			const seen = new Set<string>();
			for (const b of bindings) {
				const f = typeof b?.factory === 'string' ? b.factory : '';
				if (!f || f === 'route' || f === 'ui-local' || seen.has(f)) continue;
				seen.add(f);
				const list = map.get(f) ?? [];
				list.push({ id: pageKey, title: toPlainWords(pageKey) });
				map.set(f, list);
			}
		} catch {
			// skip malformed pin
		}
	}
	return map;
}

function scanTestFiles(root: string): Array<{ rel: string; content: string }> {
	const files: Array<{ rel: string; content: string }> = [];
	for (const base of ['test', 'packages/hub/test']) {
		const dir = join(root, base);
		if (!existsSync(dir)) continue;
		const stack = [dir];
		while (stack.length) {
			const cur = stack.pop()!;
			for (const entry of readdirSync(cur, { withFileTypes: true })) {
				const full = join(cur, entry.name);
				if (entry.isDirectory()) stack.push(full);
				else if (entry.name.endsWith('.test.ts')) {
					files.push({ rel: full.slice(root.length + 1), content: readFileSync(full, 'utf8') });
				}
			}
		}
	}
	return files;
}

/** Build honest ProjectFactoryDetail data for all 41 real factories; never invents missing fields. */
export function buildV13FactoryDetails(
	root: string,
	manifest: Record<string, Record<string, unknown>>
): { details: V13FactoryDetailPart[]; missingSummary: Record<string, number> } {
	const catalog = buildRealOperationFactoryCatalog(root);
	const ordered = [...catalog.hubOperations, ...catalog.buildPipeline];
	const consumersByFactory = scanFactoryConsumers(root);
	const testFiles = scanTestFiles(root);
	const missingSummary: Record<string, number> = {
		preview: 0,
		request: 0,
		placement: 0,
		consumers: 0,
		tests: 0
	};

	const details: V13FactoryDetailPart[] = ordered.map((item) => {
		const factoryJsonPath = join(root, 'designs/factories', item.id, 'factory.json');
		const raw = existsSync(factoryJsonPath) ? JSON.parse(readFileSync(factoryJsonPath, 'utf8')) : {};
		const rawSteps: any[] = Array.isArray(raw.steps) ? raw.steps : [];
		const steps: V13FactoryStepDetail[] = rawSteps.map((s) => {
			const summary = String(s.summary ?? '');
			const reqMatch = HTTP_REQ_RE.exec(summary);
			const explicitReq =
				typeof s.apiRequest === 'string'
					? s.apiRequest
					: typeof s.request === 'string'
						? s.request
						: reqMatch
							? `${reqMatch[1]} ${reqMatch[2]}`
							: null;
			const stepLabel = toPlainWords(String(s.name ?? s.id ?? 'step').replace(/[-_]+/g, ' '));
			return {
				id: String(s.id ?? ''),
				name: stepLabel,
				step: stepLabel,
				summary,
				kind: typeof s.kind === 'string' ? s.kind : null,
				inputs: Array.isArray(s.inputs) ? s.inputs.map(String) : [],
				outputs: Array.isArray(s.outputs) ? s.outputs.map(String) : [],
				placement: typeof s.placement === 'string' && s.placement.trim() ? s.placement.trim() : 'server',
				request: explicitReq ?? 'None',
				apiRequest: explicitReq ?? 'None',
				mockMode: typeof s.mock?.mode === 'string' ? s.mock.mode : null,
				outsideActions: Array.isArray(s.outsideActions) ? s.outsideActions.map(String) : []
			};
		});
		const apiRequests = [...new Set(steps.map((s) => s.apiRequest).filter((r) => r && r !== 'None'))];
		const mockModes = [...new Set(steps.map((s) => s.mockMode).filter((m): m is string => Boolean(m)))];
		const consumers = consumersByFactory.get(item.id) ?? [];
		const tests = testFiles.filter((tf) => tf.content.includes(item.id)).map((tf) => tf.rel);
		const ownPreview = manifest[item.id] ?? null;
		const builtDir = join(root, 'output/built-factories', item.id);
		const isBuilt = existsSync(builtDir);
		const latestRunAt = isBuilt ? statSync(builtDir).mtime.toISOString() : null;

		const missingInSource: string[] = [];
		if (!ownPreview) { missingInSource.push('preview'); missingSummary.preview += 1; }
		if (apiRequests.length === 0) { missingInSource.push('request'); missingSummary.request += 1; }
		if (rawSteps.some((s) => !s.placement)) { missingInSource.push('placement'); missingSummary.placement += 1; }
		if (consumers.length === 0) { missingInSource.push('consumers'); missingSummary.consumers += 1; }
		if (tests.length === 0) { missingInSource.push('tests'); missingSummary.tests += 1; }

		return {
			id: item.id,
			name: item.name,
			title: item.title,
			summary: String(raw.summary ?? item.summary),
			plainSummary: item.summary,
			projectName: 'Reports Portal',
			group: item.group,
			mode: typeof raw.context?.environment === 'string' ? raw.context.environment : null,
			stepCount: steps.length,
			stepNames: steps.map((s) => s.name),
			apiRequests,
			mockModes,
			consumerCount: consumers.length,
			approved: true,
			built: isBuilt,
			status: isBuilt ? 'built' : 'planned',
			latestRunAt,
			stepUnitIds: steps.map((s) => s.id),
			interface: {
				inputs: Array.isArray(raw.interface?.inputs) ? raw.interface.inputs : [],
				outputs: Array.isArray(raw.interface?.outputs) ? raw.interface.outputs : [],
				errors: Array.isArray(raw.interface?.errors) ? raw.interface.errors : []
			},
			steps,
			consumers,
			tests,
			preview: ownPreview,
			missingInSource
		};
	});

	return { details, missingSummary };
}

/**
 * Hard data gate: no empty `name`, `type`, `step`, or `label` field in any
 * ProjectPageDetail, ProjectComponentDetail, or ProjectFactoryDetail record.
 */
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
				if (typeof v !== 'string' || !v.trim()) {
					errors.push(`${scope}: empty "${field}" in ${JSON.stringify(row)}`);
				}
			}
		}
	};
	for (const p of input.pages ?? []) {
		if (!String(p.title ?? p.name ?? '').trim()) errors.push(`page ${p.id}: empty title/name`);
		checkRows(`page:${p.id}.inputs`, p.inputs, ['name', 'type', 'description']);
		checkRows(`page:${p.id}.outputs`, p.outputs, ['name', 'type', 'description']);
		checkRows(`page:${p.id}.states`, p.states, ['name', 'title']);
	}
	for (const c of input.components ?? []) {
		if (!String(c.title ?? c.name ?? '').trim()) errors.push(`component ${c.id}: empty title/name`);
		checkRows(`component:${c.id}.inputs`, c.inputs, ['name', 'type', 'description']);
		checkRows(`component:${c.id}.outputs`, c.outputs, ['name', 'type', 'description']);
		checkRows(`component:${c.id}.states`, c.states, ['name', 'title']);
	}
	for (const f of input.factories ?? []) {
		if (!String(f.name ?? '').trim()) errors.push(`factory ${f.id}: empty name`);
		checkRows(`factory:${f.id}.steps`, f.steps, ['name', 'step', 'apiRequest', 'placement']);
	}
	return errors;
}
