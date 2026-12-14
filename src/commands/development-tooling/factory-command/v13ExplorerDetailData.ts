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

export interface V13FactoryStepDetail {
	id: string;
	summary: string;
	kind: string | null;
	inputs: string[];
	outputs: string[];
	placement: string | null;
	request: string | null;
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
	stepUnitIds: string[];
	interface: { inputs: unknown[]; outputs: unknown[]; errors: unknown[] };
	steps: V13FactoryStepDetail[];
	consumers: Array<{ id: string; title: string; route?: string }>;
	tests: string[];
	preview: Record<string, unknown> | null;
	missingInSource: string[];
}

function findProofDirUpResumeChain(receiptPath: string): string | null {
	let cur = dirname(receiptPath);
	while (true) {
		const candidate = join(cur, 'proof-artifacts');
		if (existsSync(candidate)) return candidate;
		if (!basename(cur).startsWith('resume-')) break;
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return null;
}

/**
 * Build a real `ExplorerGalleryItem[]` via `buildExplorerGallery` from an accepted
 * receipt's actual `proof-artifacts/<partName>/<state>/{desktop,tablet,phone}.png` files.
 * Missing state/device slots stay explicit honest `missing: true` entries.
 */
export async function buildV13PartGallery(options: {
	receiptPath: string;
	partName: string;
	buildId: string;
	declaredStates: ExplorerGalleryState[];
	outGalleryDir?: string;
	publicPrefix?: string;
}): Promise<{ gallery: ExplorerGalleryItem[]; bytesWritten: number; filesWritten: number }> {
	const proofDir = findProofDirUpResumeChain(options.receiptPath);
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
					build: options.buildId,
					capturedAt: mtimeIso
				});
			}
		}
	}

	const states = [...discoveredStates.values()];
	if (states.length === 0) states.push({ id: 'populated', title: 'Populated' });
	return {
		gallery: buildExplorerGallery({ states, captures }),
		bytesWritten,
		filesWritten
	};
}

/** Extract real outputs, errors, inputs, states, and composition from a page/component pin. */
export function readV13PartContractFromPin(root: string, pageKey: string): {
	inputs: unknown[];
	outputs: unknown[];
	errors: unknown[];
	states: ExplorerGalleryState[];
	composition: { level: string; uses: string[] };
} {
	const pinPath = join(root, 'output/ember/opus/pins', `${pageKey}.input.json`);
	if (!existsSync(pinPath)) {
		return { inputs: [], outputs: [], errors: [], states: [{ id: 'populated', title: 'Populated' }], composition: { level: 'page', uses: [] } };
	}
	const raw = JSON.parse(readFileSync(pinPath, 'utf8'));
	const plan = raw.approvedPlan ?? raw;
	const uw = plan.uiWiring ?? {};
	const states: Array<ExplorerGalleryState & { name: string }> = (uw.states ?? [])
		.filter((s: any) => s?.name && !s.notApplicable)
		.map((s: any) => ({ id: String(s.name), name: String(s.name), title: toPlainWords(String(s.name)) }));
	const bindings: any[] = uw.bindings ?? [];
	const inputs = bindings.filter((b) => b.kind === 'field').map((b) => ({ name: b.prop, source: b.factory ?? 'prop' }));
	const outputs = bindings.filter((b) => b.kind === 'action' || b.kind === 'route').map((b) => ({ name: b.prop, kind: b.kind, target: b.route ?? b.factory ?? null }));
	const errors = (plan.errors ?? uw.errors ?? []) as unknown[];
	const uses = [...new Set((plan.parts ?? raw.parts ?? []).map((p: any) => String(p.name ?? p)).filter((n: string) => n && n !== pageKey))];
	const level = pageKey.endsWith('Page') || !pageKey.endsWith('Card') ? 'page' : 'component';
	return { inputs, outputs, errors, states: states.length ? states : [{ id: 'populated', title: 'Populated' }], composition: { level, uses } };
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
			return {
				id: String(s.id ?? ''),
				summary,
				kind: typeof s.kind === 'string' ? s.kind : null,
				inputs: Array.isArray(s.inputs) ? s.inputs.map(String) : [],
				outputs: Array.isArray(s.outputs) ? s.outputs.map(String) : [],
				placement: typeof s.placement === 'string' ? s.placement : null,
				request: typeof s.request === 'string' ? s.request : reqMatch ? `${reqMatch[1]} ${reqMatch[2]}` : null,
				mockMode: typeof s.mock?.mode === 'string' ? s.mock.mode : null,
				outsideActions: Array.isArray(s.outsideActions) ? s.outsideActions.map(String) : []
			};
		});
		const apiRequests = [...new Set(steps.map((s) => s.request).filter((r): r is string => Boolean(r)))];
		const mockModes = [...new Set(steps.map((s) => s.mockMode).filter((m): m is string => Boolean(m)))];
		const consumers = consumersByFactory.get(item.id) ?? [];
		const tests = testFiles.filter((tf) => tf.content.includes(item.id)).map((tf) => tf.rel);
		const ownPreview = manifest[item.id] ?? null;

		const missingInSource: string[] = [];
		if (!ownPreview) { missingInSource.push('preview'); missingSummary.preview += 1; }
		if (apiRequests.length === 0) { missingInSource.push('request'); missingSummary.request += 1; }
		if (steps.some((s) => !s.placement)) { missingInSource.push('placement'); missingSummary.placement += 1; }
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
			stepNames: steps.map((s) => toPlainWords(s.id)),
			apiRequests,
			mockModes,
			consumerCount: consumers.length,
			approved: true,
			built: existsSync(join(root, 'output/built-factories', item.id)),
			status: existsSync(join(root, 'output/built-factories', item.id)) ? 'built' : 'planned',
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
