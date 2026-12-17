import { modelStatusEfforts } from './modelStatusConstants';
import type {
	ModelRouteDecision,
	ModelRouteQuery,
	ModelStatusEffort,
	ModelStatusRecord,
	ModelStatusTaskType
} from './modelStatus.types';

const effortSet = new Set<string>(modelStatusEfforts);

function parseModelSpec(spec: string): { model: string; effort: ModelStatusEffort } {
	const colon = spec.lastIndexOf(':');
	if (colon > 0) {
		const candidate = spec.slice(colon + 1).toLowerCase();
		if (effortSet.has(candidate)) {
			return { model: spec.slice(0, colon), effort: candidate as ModelStatusEffort };
		}
	}
	return { model: spec, effort: 'medium' };
}

function isBuildFlexity(query: ModelRouteQuery): boolean {
	return [query.project, query.title].some((text) => /buildflexity/i.test(text ?? ''));
}

function matchesEmberEscape(
	query: ModelRouteQuery,
	escapes: readonly string[] | undefined
): boolean {
	if (!query.map_work || !escapes?.length) return false;
	const haystack = `${query.project ?? ''} ${query.title ?? ''}`.toLowerCase();
	return escapes.some((keyword) => haystack.includes(keyword.toLowerCase()));
}

function configuredRoute(
	record: ModelStatusRecord,
	taskType: ModelStatusTaskType
): { model: string; effort: ModelStatusEffort; reason: string } | undefined {
	const specs = record.routing?.taskRoutes?.[taskType];
	if (!specs?.length) return undefined;
	const parsed = parseModelSpec(specs[0]);
	return { ...parsed, reason: `configured taskRoutes.${taskType}` };
}

function deployTableRoute(
	record: ModelStatusRecord,
	query: ModelRouteQuery
): { model: string; effort: ModelStatusEffort; reason: string } | undefined {
	const { table } = record;
	const chosen = isBuildFlexity(query) ? (table.deployBuildflexity ?? table.deploy) : table.deploy;
	if (chosen) return { ...parseModelSpec(chosen), reason: 'model-status deploy rule' };
	return table.defaultEmber
		? { model: 'opus', effort: 'high', reason: 'ember deploy rule' }
		: undefined;
}

function fixedTableRoute(
	record: ModelStatusRecord,
	query: ModelRouteQuery,
	taskType: ModelStatusTaskType
): { model: string; effort: ModelStatusEffort; reason: string } | undefined {
	const { table } = record;
	if (taskType === 'coordinator' && table.coordinator) {
		return { ...parseModelSpec(table.coordinator), reason: 'model-status coordinator rule' };
	}
	if (taskType === 'design' && table.design) {
		return { ...parseModelSpec(table.design), reason: 'model-status design rule' };
	}
	if (taskType === 'deploy' || query.live_deploy) return deployTableRoute(record, query);
	return undefined;
}

function antigravityEffort(taskType: ModelStatusTaskType): ModelStatusEffort {
	if (taskType === 'hard') return 'high';
	if (taskType === 'simple') return 'low';
	return 'medium';
}

function defaultPolicyRoute(
	record: ModelStatusRecord,
	query: ModelRouteQuery,
	taskType: ModelStatusTaskType
): { model: string; effort: ModelStatusEffort; reason: string } {
	const { table } = record;
	if (table.defaultAstra) {
		return { model: 'gpt-6.3-astra', effort: 'medium', reason: 'model-status defaultAstra' };
	}
	if (table.defaultEmber) {
		if (matchesEmberEscape(query, table.mapEmberEscapes)) {
			return { model: 'opus', effort: 'high', reason: 'model-status map escape keyword' };
		}
		return { model: 'ember', effort: 'medium', reason: 'model-status defaultEmber' };
	}
	if (table.defaultAntigravity) {
		return {
			model: 'antigravity-claude-sonnet-5-5',
			effort: antigravityEffort(taskType),
			reason: 'model-status defaultAntigravity'
		};
	}
	if (table.defaultGemini === 'neon') {
		return { model: 'gemini-4-neon', effort: 'medium', reason: 'model-status defaultGemini neon' };
	}
	if (taskType === 'module-job') {
		return { model: 'haiku', effort: 'medium', reason: 'default module-job route' };
	}
	return { model: 'sonnet', effort: 'medium', reason: 'built-in fallback route' };
}

/** Resolve the effective model route natively on Cloudflare without requiring the primary Mac. */
export function resolveModelRoute(
	record: ModelStatusRecord,
	query: ModelRouteQuery
): ModelRouteDecision {
	const taskType: ModelStatusTaskType =
		query.task_type ?? (query.live_deploy ? 'deploy' : 'default');
	const chosen =
		configuredRoute(record, taskType) ??
		fixedTableRoute(record, query, taskType) ??
		defaultPolicyRoute(record, query, taskType);
	return {
		...chosen,
		version: record.version,
		set_at: record.set_at,
		hash: record.hash
	};
}
