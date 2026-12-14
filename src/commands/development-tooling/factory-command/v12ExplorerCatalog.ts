import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ExplorerFactoryTile {
	id: string;
	name: string;
	title: string;
	kind: 'factory';
	summary: string;
	stepCount: number;
	steps: Array<{ id: string; summary: string; inputs: string[]; outputs: string[] }>;
}

export interface ExplorerFactoryExclusion {
	name: string;
	reason: 'legacy-page-shaped-factory' | 'cli-pipeline-meta-factory';
}

export interface ExplorerFactoryCatalog {
	totalScanned: number;
	factories: ExplorerFactoryTile[];
	excluded: ExplorerFactoryExclusion[];
}

const LEGACY_PAGE_SHAPED = new Set([
	'AgentsFactory',
	'HomeFactory',
	'HubPagesShellFactory',
	'HubProjectsPageFactory',
	'HubRemindersPageFactory',
	'HubScheduledPageFactory',
	'HubSettingsPageFactory',
	'HubTasksPageFactory',
	'HubhomeFactory',
	'HubpersonalFactory',
	'NeedsYouAnswerFactory',
	'PlansFactory',
	'ProjectDetailFactory',
	'RemindersFactory',
	'SyncFactory',
	'TaskDetailFactory',
	'TasksFactory',
	'VaultFactory',
	'VaultRequestsFactory'
]);

const CLI_PIPELINE_META = new Set([
	'BuildFactory',
	'DesignFactory',
	'FactoryBuildFactory',
	'FactoryPlanFactory',
	'PlanFactory',
	'TestFactory',
	'UIBuildFactory',
	'UIDesignFactory',
	'UIPlanFactory',
	'UiDesign'
]);

export function toPlainWords(name: string): string {
	const words = name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.trim();
	return words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : name;
}

const SENSITIVE_OR_LOCAL_RE = /(?:\/(?:Users|private|tmp)\/[^\s,;]+|C:\\[^\s,;]+|sk-[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{10,}|AKIA[A-Z0-9]{16})/g;

export function sanitizeOneSentence(raw: string, fallbackTitle: string): string {
	const cleaned = raw
		.replace(/`+/g, '')
		.replace(SENSITIVE_OR_LOCAL_RE, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!cleaned) return `${fallbackTitle} operation.`;
	const first = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
	return first.length > 140 ? `${first.slice(0, 137).trimEnd()}...` : first;
}

export function buildRealOperationFactoryCatalog(repoRoot: string): ExplorerFactoryCatalog {
	const designsDir = join(repoRoot, 'designs/factories');
	const excluded: ExplorerFactoryExclusion[] = [];
	const factories: ExplorerFactoryTile[] = [];
	let totalScanned = 0;

	if (!existsSync(designsDir)) {
		return { totalScanned, factories, excluded };
	}

	for (const name of readdirSync(designsDir).sort()) {
		const specPath = join(designsDir, name, 'factory.json');
		if (!existsSync(specPath)) continue;
		totalScanned++;

		if (LEGACY_PAGE_SHAPED.has(name) || /^Hub.*Factory$/i.test(name)) {
			excluded.push({ name, reason: 'legacy-page-shaped-factory' });
			continue;
		}
		if (CLI_PIPELINE_META.has(name)) {
			excluded.push({ name, reason: 'cli-pipeline-meta-factory' });
			continue;
		}

		const spec = JSON.parse(readFileSync(specPath, 'utf8')) as {
			summary?: string;
			steps?: Array<{ id?: string; summary?: string; inputs?: string[]; outputs?: string[] }>;
		};
		const title = toPlainWords(name);
		const summary = sanitizeOneSentence(String(spec.summary ?? ''), title);
		const steps = Array.isArray(spec.steps)
			? spec.steps.map((s) => ({
					id: String(s.id ?? ''),
					summary: sanitizeOneSentence(String(s.summary ?? ''), String(s.id ?? 'step')),
					inputs: Array.isArray(s.inputs) ? s.inputs.map(String) : [],
					outputs: Array.isArray(s.outputs) ? s.outputs.map(String) : []
				}))
			: [];

		factories.push({
			id: name,
			name,
			title,
			kind: 'factory',
			summary,
			stepCount: steps.length,
			steps
		});
	}

	return { totalScanned, factories, excluded };
}
