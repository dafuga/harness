import { TrackerHubInputError } from '../protocol/TrackerHubInputError';
import { modelStatusEfforts, modelStatusTaskTypes } from './modelStatusConstants';
import type {
	ModelStatusEffort,
	ModelStatusLadderEntry,
	ModelStatusRoutingConfig,
	ModelStatusTaskType
} from './modelStatus.types';

const allowedRoutingKeys = new Set([
	'exhaustedModels',
	'ladder',
	'learning',
	'claudeOnlyUntil',
	'taskRoutes',
	'gemini'
]);
const allowedLadderIds = new Set(['haiku', 'terra', 'sol']);
const allowedEfforts = new Set<string>(modelStatusEfforts);
const allowedTaskTypes = new Set<string>(modelStatusTaskTypes);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateExhaustedModels(raw: unknown): string[] | undefined {
	if (raw === undefined) return undefined;
	if (!Array.isArray(raw) || raw.length > 64)
		throw new TrackerHubInputError(400, 'invalid exhaustedModels');
	return raw.map((model) => {
		if (typeof model !== 'string' || !model.trim() || model.length > 160)
			throw new TrackerHubInputError(400, 'invalid exhausted model ID');
		return model.trim();
	});
}

function validateLadder(raw: unknown): readonly ModelStatusLadderEntry[] | undefined {
	if (raw === undefined) return undefined;
	if (!Array.isArray(raw) || raw.length > 3) {
		throw new TrackerHubInputError(400, 'invalid routing ladder');
	}
	return raw.map((entry) => {
		if (!isRecord(entry) || !allowedLadderIds.has(String(entry.id))) {
			throw new TrackerHubInputError(400, 'invalid ladder entry id');
		}
		if (typeof entry.model !== 'string' || !entry.model.trim() || entry.model.length > 120) {
			throw new TrackerHubInputError(400, 'invalid ladder entry model');
		}
		if (entry.effort !== undefined && !allowedEfforts.has(String(entry.effort))) {
			throw new TrackerHubInputError(400, 'invalid ladder entry effort');
		}
		return {
			id: entry.id as 'haiku' | 'terra' | 'sol',
			model: entry.model.trim(),
			...(entry.effort ? { effort: entry.effort as ModelStatusEffort } : {})
		};
	});
}

function validateTaskRoutes(
	raw: unknown
): Partial<Record<ModelStatusTaskType, readonly string[]>> | undefined {
	if (raw === undefined) return undefined;
	if (!isRecord(raw)) throw new TrackerHubInputError(400, 'invalid taskRoutes');
	const routes: Partial<Record<ModelStatusTaskType, readonly string[]>> = {};
	for (const [key, specs] of Object.entries(raw)) {
		if (
			!allowedTaskTypes.has(key) ||
			!Array.isArray(specs) ||
			specs.length < 1 ||
			specs.length > 6
		) {
			throw new TrackerHubInputError(400, `invalid taskRoutes entry: ${key}`);
		}
		routes[key as ModelStatusTaskType] = specs.map((spec) => {
			if (typeof spec !== 'string' || !spec.trim() || spec.length > 160) {
				throw new TrackerHubInputError(400, `invalid model spec in taskRoutes.${key}`);
			}
			return spec.trim();
		});
	}
	return routes;
}

function validateIsoTimestamp(raw: unknown): string | undefined {
	if (raw === undefined) return undefined;
	if (typeof raw !== 'string' || Number.isNaN(Date.parse(raw))) {
		throw new TrackerHubInputError(400, 'invalid claudeOnlyUntil timestamp');
	}
	return raw;
}

function validateOptionalObject<T>(raw: unknown, field: string): T | undefined {
	if (raw === undefined) return undefined;
	if (!isRecord(raw)) throw new TrackerHubInputError(400, `invalid ${field} routing config`);
	return raw as T;
}

function validateKeys(raw: Record<string, unknown>) {
	for (const key of Object.keys(raw)) {
		if (!allowedRoutingKeys.has(key)) {
			throw new TrackerHubInputError(400, `unknown routing key: ${key}`);
		}
	}
}

export function validateRoutingConfig(raw: unknown): ModelStatusRoutingConfig | undefined {
	if (raw === undefined) return undefined;
	if (!isRecord(raw)) throw new TrackerHubInputError(400, 'routing must be an object');
	validateKeys(raw);
	const exhaustedModels = validateExhaustedModels(raw.exhaustedModels);
	const ladder = validateLadder(raw.ladder);
	const taskRoutes = validateTaskRoutes(raw.taskRoutes);
	const claudeOnlyUntil = validateIsoTimestamp(raw.claudeOnlyUntil);
	const gemini = validateOptionalObject<{ enabled?: boolean; model?: string }>(
		raw.gemini,
		'gemini'
	);
	const learning = validateOptionalObject<{ minSamples?: number; upBelow?: number }>(
		raw.learning,
		'learning'
	);
	return {
		...(exhaustedModels ? { exhaustedModels } : {}),
		...(ladder ? { ladder } : {}),
		...(taskRoutes ? { taskRoutes } : {}),
		...(claudeOnlyUntil ? { claudeOnlyUntil } : {}),
		...(gemini ? { gemini } : {}),
		...(learning ? { learning } : {})
	};
}
