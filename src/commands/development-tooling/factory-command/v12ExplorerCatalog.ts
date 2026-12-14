import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	ExplorerFactoryCatalog,
	ExplorerFactoryExclusion,
	ExplorerFactoryGroup,
	ExplorerFactoryTile
} from './v12ExplorerCatalog.types';

export type {
	ExplorerFactoryCatalog,
	ExplorerFactoryExclusion,
	ExplorerFactoryGroup,
	ExplorerFactoryTile
};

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

const RETIRED_FACTORIES = new Set(['SyncHubTables', 'SyncHubTablesData']);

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

const PLAIN_TITLE_OVERRIDES: Record<string, string> = {
	SignInGoogle: 'Sign in with Google',
	ReadOpenAsks: 'Read questions waiting for you',
	UiDesign: 'UI design'
};

export function toPlainWords(name: string): string {
	if (PLAIN_TITLE_OVERRIDES[name]) return PLAIN_TITLE_OVERRIDES[name];
	const words = name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.trim();
	if (!words) return name;
	return words
		.split(/\s+/)
		.map((w, idx) => {
			if (/^(?:UI|ID|API)$/i.test(w)) return w.toUpperCase();
			if (/^google$/i.test(w)) return 'Google';
			return idx === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase();
		})
		.join(' ');
}

const SENSITIVE_OR_LOCAL_RE = /(?:\/(?:Users|private|tmp)\/[^\s,;]+|C:\\[^\s,;]+|sk-[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{10,}|AKIA[A-Z0-9]{16})/g;
const STALE_D1_HUB_RE =
	/\b(?:D1\s+tables?|D1\s+hub_[a-z_]+|hub_(?:tasks|needs_you|agents|reminders|scheduled|plans|quota|vault_requests|overview|sync)|SyncHubTables(?:Data)?)\b/gi;

export function sanitizeOneSentence(raw: string, fallbackTitle: string): string {
	const cleaned = raw
		.replace(/`+/g, '')
		.replace(SENSITIVE_OR_LOCAL_RE, '')
		.replace(STALE_D1_HUB_RE, 'Linked Mac, encrypted')
		.replace(/\s+/g, ' ')
		.trim();
	if (!cleaned) return `${fallbackTitle} operation.`;
	const first = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
	return first.length > 140 ? `${first.slice(0, 137).trimEnd()}...` : first;
}

const FORBIDDEN_JARGON_RE = /\b(?:descriptor|runtime|nonvisual|idempotent|D1|POST|GET|owner-scoped)\b/i;

export function validatePlainSummary(text: string): string | null {
	const trimmed = text.trim();
	if (!trimmed) return 'empty plainSummary';
	if (trimmed.length > 90) return `too long (${trimmed.length} > 90 chars)`;
	if (trimmed.endsWith('...') || !trimmed.endsWith('.')) return 'must end with a period (never cut off)';
	const jargon = FORBIDDEN_JARGON_RE.exec(trimmed);
	if (jargon) return `contains developer jargon "${jargon[0]}"`;
	if (SENSITIVE_OR_LOCAL_RE.test(trimmed)) return 'contains local path or secret';
	return null;
}

export function buildRealOperationFactoryCatalog(repoRoot: string): ExplorerFactoryCatalog {
	const designsDir = join(repoRoot, 'designs/factories');
	const excluded: ExplorerFactoryExclusion[] = [];
	const hubOperations: ExplorerFactoryTile[] = [];
	const buildPipeline: ExplorerFactoryTile[] = [];
	let totalScanned = 0;

	if (!existsSync(designsDir)) {
		return { totalScanned, factories: [], hubOperations, buildPipeline, excluded };
	}

	for (const name of readdirSync(designsDir).sort()) {
		const specPath = join(designsDir, name, 'factory.json');
		if (!existsSync(specPath)) continue;
		totalScanned++;

		if (RETIRED_FACTORIES.has(name)) {
			excluded.push({ name, reason: 'retired-factory' });
			continue;
		}
		if (LEGACY_PAGE_SHAPED.has(name) || /^Hub.*Factory$/i.test(name)) {
			excluded.push({ name, reason: 'legacy-page-shaped-factory' });
			continue;
		}
		const group: ExplorerFactoryGroup = CLI_PIPELINE_META.has(name) ? 'build-pipeline' : 'hub-operations';

		const spec = JSON.parse(readFileSync(specPath, 'utf8')) as {
			plainSummary?: string;
			summary?: string;
			steps?: Array<{ id?: string; summary?: string; inputs?: string[]; outputs?: string[] }>;
		};
		const plainFile = join(designsDir, name, 'plain-summary.json');
		let plainFromSibling: string | undefined;
		if (existsSync(plainFile)) {
			try {
				plainFromSibling = (JSON.parse(readFileSync(plainFile, 'utf8')) as { plainSummary?: string }).plainSummary;
			} catch {
				// ignore malformed sibling
			}
		}
		const title = toPlainWords(name);
		const candidatePlain = plainFromSibling ?? spec.plainSummary;
		const plain = typeof candidatePlain === 'string' && !validatePlainSummary(candidatePlain) ? candidatePlain.trim() : null;
		const summary = plain ?? sanitizeOneSentence(String(spec.summary ?? ''), title);
		const steps = Array.isArray(spec.steps)
			? spec.steps.map((s) => ({
					id: String(s.id ?? ''),
					summary: sanitizeOneSentence(String(s.summary ?? ''), String(s.id ?? 'step')),
					inputs: Array.isArray(s.inputs) ? s.inputs.map(String) : [],
					outputs: Array.isArray(s.outputs) ? s.outputs.map(String) : []
				}))
			: [];

		const tile: ExplorerFactoryTile = {
			id: name,
			name,
			title,
			kind: 'factory',
			group,
			summary,
			stepCount: steps.length,
			steps
		};
		if (group === 'build-pipeline') buildPipeline.push(tile);
		else hubOperations.push(tile);
	}

	return {
		totalScanned,
		factories: [...hubOperations, ...buildPipeline],
		hubOperations,
		buildPipeline,
		excluded
	};
}
