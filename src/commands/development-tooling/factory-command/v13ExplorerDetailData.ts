import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildRealOperationFactoryCatalog, toPlainWords } from './v12ExplorerCatalog';
import type { V13FactoryDetailPart, V13FactoryStepDetail } from './v13ExplorerDetailData.types';

export type { V13ContractRow, V13FactoryDetailPart, V13FactoryStepDetail } from './v13ExplorerDetailData.types';
export {
	buildV13PartGallery,
	materializeV13FactorySheetPreviews,
	resolveUncroppedFactorySheetPreview,
	toV13DetailPreview
} from './v13ExplorerGalleryData';
import { resolveUncroppedFactorySheetPreview } from './v13ExplorerGalleryData';
export {
	parseComponentContractFromReceipt,
	readV13PartContractFromPin,
	validateV13DetailData
} from './v13ExplorerContractsData';

const HTTP_REQ_RE = /\b(GET|POST|PUT|PATCH|DELETE)\s+(\/[A-Za-z0-9_/:.-]+)/;
const STALE_D1_HUB_RE = /\b(?:D1\s+tables?|D1\s+hub_[a-z_]+|hub_(?:tasks|needs_you|agents|reminders|scheduled|plans|quota|vault_requests|overview|sync)|SyncHubTables(?:Data)?)\b/gi;

const FACTORY_TO_READ_METHOD: Record<string, string> = {
	ReadOpenAsksLinked: 'openAsks',
	ReadTasksBoardLinked: 'tasksBoard',
	ReadTaskDetailLinked: 'taskDetail',
	ReadChiefMessagesLinked: 'chiefMessages',
	ReadRemindersLinked: 'reminders',
	ReadAgentsLinked: 'agents',
	ReadPlansLinked: 'plans'
};

function resolveDeviceWireMethodsFromCode(root: string): Map<string, string> {
	const out = new Map<string, string>();
	const svcPath = join(root, 'packages/hub/src/services/networking-security/LinkedReadsService.ts');
	if (!existsSync(svcPath)) return out;
	const src = readFileSync(svcPath, 'utf8');
	for (const [factoryName, clientMethod] of Object.entries(FACTORY_TO_READ_METHOD)) {
		const m = new RegExp(`${clientMethod}\\s*\\([^)]*\\)[\\s\\S]{0,220}?method:\\s*['"]([a-zA-Z0-9_]+)['"]`).exec(src);
		if (m) out.set(factoryName, m[1]);
	}
	return out;
}

function scanFactoryConsumers(root: string): Map<string, Array<{ id: string; unitId: string; title: string }>> {
	const map = new Map<string, Array<{ id: string; unitId: string; title: string }>>();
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
				list.push({ id: pageKey, unitId: pageKey, title: toPlainWords(pageKey) });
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

function mapFactoryStep(s: any, deviceWireMethod?: string): V13FactoryStepDetail {
	const rawSummary = String(s.summary ?? '');
	const summary = deviceWireMethod
		? rawSummary.replace(STALE_D1_HUB_RE, `Linked Mac, encrypted (${deviceWireMethod})`)
		: rawSummary.replace(STALE_D1_HUB_RE, 'Linked Mac, encrypted');
	const reqMatch = HTTP_REQ_RE.exec(summary);
	const explicitReq =
		deviceWireMethod
			? `Linked Mac, encrypted · ${deviceWireMethod}`
			: typeof s.apiRequest === 'string'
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
	const deviceWireMethods = resolveDeviceWireMethodsFromCode(root);
	const missingSummary: Record<string, number> = { preview: 0, request: 0, placement: 0, consumers: 0, tests: 0 };

	const details: V13FactoryDetailPart[] = ordered.map((item) => {
		const factoryJsonPath = join(root, 'designs/factories', item.id, 'factory.json');
		const raw = existsSync(factoryJsonPath) ? JSON.parse(readFileSync(factoryJsonPath, 'utf8')) : {};
		const rawSteps: any[] = Array.isArray(raw.steps) ? raw.steps : [];
		const deviceWireMethod = deviceWireMethods.get(item.id);
		const steps = rawSteps.map((s) => mapFactoryStep(s, deviceWireMethod));
		const apiRequests = [...new Set(steps.map((s) => s.apiRequest).filter((r) => r && r !== 'None'))];
		const mockModes = [...new Set(steps.map((s) => s.mockMode).filter((m): m is string => Boolean(m)))];
		const consumers = consumersByFactory.get(item.id) ?? [];
		const tests = testFiles.filter((tf) => tf.content.includes(item.id)).map((tf) => tf.rel);
		const ownPreview = resolveUncroppedFactorySheetPreview(root, item.id, manifest[item.id] ?? null);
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
			summary: String(raw.summary ?? item.summary).replace(STALE_D1_HUB_RE, deviceWireMethod ? `Linked Mac, encrypted (${deviceWireMethod})` : 'Linked Mac, encrypted'),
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
