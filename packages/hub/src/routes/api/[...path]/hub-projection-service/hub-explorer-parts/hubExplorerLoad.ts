// @harness-uid u_exploredata4
import { z } from 'zod';
import { scenarioManifestSchema } from '../../../../../../../../src/core/unitTypes';
import type { ScenarioManifest } from '../../../../../../../../src/core/unitTypes';
import { hubCatalog } from '../../../../../utils/networking-security/hub-catalog/hubCatalog';
import { hubRead, type HubSourceContext } from '../../../../../utils/development-tooling/hubSource';
import { hubJson } from '../../../../../utils/development-tooling/hubJson';
import { buildExplorerParts, findExplorerPart } from './hubExplorerParts';
import type {
	ExplorerBuildPart,
	ExplorerFactorySource,
	ExplorerPartDetail,
	ExplorerPartKind,
	ExplorerPartsData
} from './hubExplorerParts.types';

const factoryNamePattern = /^[A-Za-z][A-Za-z0-9_-]*$/;
const factoryPathPattern = /^designs\/factories\/([^/]+)\/factory\.json$/;
const scenarioPathPattern = /^specification\/scenarios\/[^/]+\.json$/;

const namedField = z.object({ name: z.string(), type: z.string() }).passthrough();
const factoryStepSchema = z
	.object({
		id: z.string(),
		name: z.string().optional(),
		summary: z.string().optional().default(''),
		kind: z.string().optional().default(''),
		inputs: z.array(z.string()).optional().default([]),
		outputs: z.array(z.string()).optional().default([]),
		placement: z.string().optional(),
		apiRequest: z.string().optional(),
		api: z.string().optional(),
		mock: z.object({ mode: z.string().optional() }).passthrough().optional()
	})
	.passthrough();
const factoryDocSchema = z
	.object({
		name: z.string(),
		summary: z.string().optional().default(''),
		context: z.object({ environment: z.string().optional() }).passthrough().optional(),
		steps: z.array(factoryStepSchema).optional().default([]),
		interface: z
			.object({
				inputs: z.array(namedField).optional().default([]),
				outputs: z.array(namedField).optional().default([]),
				errors: z
					.array(z.union([z.string(), z.object({ code: z.string() }).passthrough()]))
					.optional()
					.default([])
			})
			.passthrough()
			.optional()
	})
	.passthrough();
const receiptSchema = z
	.object({
		status: z.string().optional(),
		steps: z
			.array(
				z
					.object({
						stepId: z.string(),
						verdicts: z.array(z.object({ passed: z.boolean() }).passthrough()).optional()
					})
					.passthrough()
			)
			.optional()
	})
	.passthrough();
const buildRegistrySchema = z
	.object({
		parts: z.record(
			z.string(),
			z
				.object({
					unitId: z.string(),
					status: z.string().optional(),
					owners: z.array(z.string()).optional(),
					firstWriter: z.string().optional()
				})
				.passthrough()
		)
	})
	.passthrough();

/** Load the full parts projection for one project at the context's pinned commit. */
export async function hubExplorerParts(
	context: HubSourceContext,
	projectId: string,
	projectName?: string
): Promise<ExplorerPartsData> {
	const catalog = await hubCatalog(context);
	const [scenarios, factories, parts] = await Promise.all([
		loadScenarios(context),
		loadFactories(context),
		loadBuildParts(context)
	]);
	return buildExplorerParts(
		{
			units: catalog.units,
			items: catalog.items,
			listed: catalog.listed,
			records: catalog.records,
			scenarios,
			factories,
			parts
		},
		projectId,
		context.commit,
		projectName ?? context.repository.name
	);
}

/** Load one part detail by stable scoped id; absent ids fail as not-found. */
export async function hubExplorerPart(
	context: HubSourceContext,
	projectId: string,
	kind: ExplorerPartKind,
	partId: string,
	projectName?: string
): Promise<ExplorerPartDetail> {
	return findExplorerPart(await hubExplorerParts(context, projectId, projectName), kind, partId);
}

async function loadScenarios(context: HubSourceContext): Promise<ScenarioManifest[]> {
	const scenarios: ScenarioManifest[] = [];
	for (const entry of context.entries) {
		if (!scenarioPathPattern.test(entry.path)) continue;
		// A corrupt scenario loses only its own states and tests; the catalog still stands.
		try {
			const parsed = scenarioManifestSchema.safeParse(hubJson(await hubRead(context, entry.path)));
			if (parsed.success && entry.path === `specification/scenarios/${parsed.data.id}.json`) {
				scenarios.push(parsed.data);
			}
		} catch {
			continue;
		}
	}
	return scenarios;
}

async function loadFactories(context: HubSourceContext): Promise<ExplorerFactorySource[]> {
	const paths = new Set(context.entries.map((entry) => entry.path));
	const factories: ExplorerFactorySource[] = [];
	for (const entry of context.entries) {
		const folder = factoryPathPattern.exec(entry.path)?.[1];
		if (!folder || !factoryNamePattern.test(folder)) continue;
		const factory = await factorySourceOf(context, paths, entry.path, folder);
		if (factory) factories.push(factory);
	}
	return factories.sort((a, b) => a.name.localeCompare(b.name));
}

async function factorySourceOf(
	context: HubSourceContext,
	paths: Set<string>,
	path: string,
	folder: string
): Promise<ExplorerFactorySource | null> {
	let parsed: z.infer<typeof factoryDocSchema>;
	try {
		parsed = factoryDocSchema.parse(hubJson(await hubRead(context, path)));
	} catch {
		return null;
	}
	if (parsed.name !== folder) return null;
	const envMode = parsed.context?.environment?.trim().toLowerCase();
	const mode: 'mock' | 'live' | null =
		envMode === 'live' ? 'live' : envMode === 'mock' ? 'mock' : null;
	return {
		name: parsed.name,
		summary: parsed.summary,
		approved: paths.has(`designs/factories/${folder}/approved.json`),
		mode,
		steps: parsed.steps.map((step) => ({
			id: step.id,
			name: step.name ?? null,
			summary: step.summary,
			kind: step.kind,
			inputs: [...step.inputs],
			outputs: [...step.outputs],
			placement: step.placement ?? null,
			mockMode: step.mock?.mode ?? null,
			apiRequest: step.apiRequest ?? step.api ?? null
		})),
		interfaceInputs: parsed.interface?.inputs ?? [],
		interfaceOutputs: parsed.interface?.outputs ?? [],
		interfaceErrors: (parsed.interface?.errors ?? []).map((error) =>
			typeof error === 'string' ? error : error.code
		),
		lastRun: await loadReceipt(context, paths, folder)
	};
}

async function loadReceipt(
	context: HubSourceContext,
	paths: Set<string>,
	folder: string
): Promise<ExplorerFactorySource['lastRun']> {
	const path = `output/built-factories/${folder}/receipt.json`;
	if (!paths.has(path)) return null;
	try {
		const receipt = receiptSchema.parse(hubJson(await hubRead(context, path)));
		return {
			status: receipt.status ?? null,
			steps: (receipt.steps ?? []).map((step) => ({
				id: step.stepId,
				passed: step.verdicts?.length ? step.verdicts.every((verdict) => verdict.passed) : null
			}))
		};
	} catch {
		return null;
	}
}

async function loadBuildParts(context: HubSourceContext): Promise<ExplorerBuildPart[]> {
	const path = 'harness.build.registry.json';
	if (!context.entries.some((entry) => entry.path === path)) return [];
	try {
		const parsed = buildRegistrySchema.parse(hubJson(await hubRead(context, path)));
		return Object.values(parsed.parts).map((part) => ({
			unitId: part.unitId,
			status: part.status ?? null,
			owners: [...(part.owners ?? [])],
			firstWriter: part.firstWriter ?? null
		}));
	} catch {
		return [];
	}
}
