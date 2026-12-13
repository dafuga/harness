import type { ComponentManifest, ScenarioManifest } from '../../../../src/core/unitTypes';
import type { CatalogEntity } from '../../../desktop/src/models/development-tooling/Desktop.types';

export const declared = (inputs: unknown[], outputs: unknown[]) => ({
	origin: 'declared',
	inputs,
	outputs,
	errors: [],
	errorStatus: 'none-found',
	operations: [],
	initialization: []
});

export const manifest = (over: Record<string, unknown>): ComponentManifest =>
	({
		schemaVersion: 1,
		responsibilityOrigin: 'derived',
		status: 'active',
		owns: { source: [], symbols: [] },
		contract: declared([], []),
		dependencies: [],
		runtime: { kind: 'module', entry: 'x.ts', targets: [{ kind: 'module', entry: 'x.ts' }] },
		scenarios: [],
		budgets: { size: 'frozen', complexity: 'frozen', performance: [] },
		title: 'Title',
		responsibility: 'Responsibility.',
		kind: 'page',
		id: 'x.page',
		...over
	}) as unknown as ComponentManifest;

export const item = (over: Record<string, unknown>): CatalogEntity =>
	({
		category: 'pages',
		kind: 'page',
		title: 'Title',
		summary: 'Summary.',
		changed: false,
		planned: false,
		hasPlan: false,
		lifecycle: null,
		verification: 'unknown',
		verificationNote: 'No complete verification for this entity at this commit has been loaded.',
		latestVersion: null,
		approvedVersion: null,
		threadCount: 0,
		thumbnail: null,
		id: 'x.page',
		...over
	}) as unknown as CatalogEntity;

export const scenario = (over: Record<string, unknown>): ScenarioManifest =>
	({
		schemaVersion: 1,
		id: 'x-states',
		title: 'States',
		kind: 'ui',
		units: [],
		states: [{ id: 'ready', title: 'Ready', coverage: 'required' }],
		viewports: [{ id: 'desktop', width: 1440, height: 900 }],
		tests: [],
		evidence: [],
		...over
	}) as unknown as ScenarioManifest;
