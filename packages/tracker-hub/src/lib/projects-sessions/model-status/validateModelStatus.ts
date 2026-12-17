import { TrackerHubInputError } from '../protocol/TrackerHubInputError';
import { modelStatusTaskTypes } from './modelStatusConstants';
import type {
	ModelRouteQuery,
	ModelStatusPublishInput,
	ModelStatusTaskTable,
	ModelStatusTaskType
} from './modelStatus.types';
import { parseModelStatusMarkdown } from './parseModelStatusMarkdown';
import { validateRoutingConfig } from './validateModelStatusRouting';

export { validateRoutingConfig } from './validateModelStatusRouting';

const allowedTableKeys = new Set([
	'defaultAstra',
	'defaultEmber',
	'mapEmberEscapes',
	'defaultAntigravity',
	'defaultGemini',
	'coordinator',
	'design',
	'deployBuildflexity',
	'deploy'
]);
const allowedTaskTypes = new Set<string>(modelStatusTaskTypes);
const maxMarkdownBytes = 64 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalModelSpec(value: unknown, field: string): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'string' || !value.trim() || value.length > 160) {
		throw new TrackerHubInputError(400, `invalid ${field} model spec`);
	}
	return value.trim();
}

function optionalEscapes(value: unknown): readonly string[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length > 80) {
		throw new TrackerHubInputError(400, 'invalid mapEmberEscapes');
	}
	return value.map((entry) => {
		if (typeof entry !== 'string' || !entry.trim() || entry.length > 160) {
			throw new TrackerHubInputError(400, 'invalid mapEmberEscapes entry');
		}
		return entry.trim();
	});
}

function validateDefaultFlags(raw: Record<string, unknown>): ModelStatusTaskTable {
	const result: ModelStatusTaskTable = {};
	if (raw.defaultAstra !== undefined) {
		if (raw.defaultAstra !== true) throw new TrackerHubInputError(400, 'invalid defaultAstra');
		result.defaultAstra = true;
	}
	if (raw.defaultEmber !== undefined) {
		if (raw.defaultEmber !== true) throw new TrackerHubInputError(400, 'invalid defaultEmber');
		result.defaultEmber = true;
	}
	if (raw.defaultAntigravity !== undefined) {
		if (raw.defaultAntigravity !== true) {
			throw new TrackerHubInputError(400, 'invalid defaultAntigravity');
		}
		result.defaultAntigravity = true;
	}
	if (raw.defaultGemini !== undefined) {
		if (raw.defaultGemini !== 'neon') throw new TrackerHubInputError(400, 'invalid defaultGemini');
		result.defaultGemini = 'neon';
	}
	return result;
}

export function validateModelStatusTable(raw: unknown): ModelStatusTaskTable {
	if (!isRecord(raw)) throw new TrackerHubInputError(400, 'task table must be an object');
	for (const key of Object.keys(raw)) {
		if (!allowedTableKeys.has(key))
			throw new TrackerHubInputError(400, `unknown task table key: ${key}`);
	}
	const table: ModelStatusTaskTable = {
		...validateDefaultFlags(raw),
		mapEmberEscapes: optionalEscapes(raw.mapEmberEscapes),
		coordinator: optionalModelSpec(raw.coordinator, 'coordinator'),
		design: optionalModelSpec(raw.design, 'design'),
		deployBuildflexity: optionalModelSpec(raw.deployBuildflexity, 'deployBuildflexity'),
		deploy: optionalModelSpec(raw.deploy, 'deploy')
	};
	const cleaned = Object.fromEntries(
		Object.entries(table).filter(([, value]) => value !== undefined)
	) as ModelStatusTaskTable;
	if (Object.keys(cleaned).length === 0) {
		throw new TrackerHubInputError(400, 'model-status table must declare at least one rule');
	}
	return cleaned;
}

function resolveIncomingTable(payload: Record<string, unknown>): ModelStatusTaskTable {
	if (payload.markdown !== undefined && payload.table !== undefined) {
		throw new TrackerHubInputError(400, 'provide either markdown or table, not both');
	}
	if (payload.markdown !== undefined) {
		if (typeof payload.markdown !== 'string' || payload.markdown.length > maxMarkdownBytes) {
			throw new TrackerHubInputError(400, 'invalid model-status markdown');
		}
		return validateModelStatusTable(parseModelStatusMarkdown(payload.markdown));
	}
	return validateModelStatusTable(payload.table);
}

function optionalInt(value: unknown, field: string, min: number): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) {
		throw new TrackerHubInputError(400, `invalid ${field}`);
	}
	return value;
}

function requireStringField(value: unknown, field: string): string {
	if (typeof value !== 'string' || !value.trim() || value.length > 160) {
		throw new TrackerHubInputError(400, `${field} is required`);
	}
	return value.trim();
}

function optionalActorOwner(value: unknown): 'mac' | 'worker' | undefined {
	if (value === undefined) return undefined;
	if (value !== 'mac' && value !== 'worker') {
		throw new TrackerHubInputError(400, 'invalid actor_owner');
	}
	return value;
}

export function validatePublishInput(
	payload: Record<string, unknown>,
	now: number
): ModelStatusPublishInput {
	const table = resolveIncomingTable(payload);
	const routing = validateRoutingConfig(payload.routing);
	const setAt = optionalInt(payload.set_at, 'set_at', 0) ?? now;
	const operation = requireStringField(payload.operation, 'operation');
	const version = optionalInt(payload.version, 'version', 1);
	const expectedVersion = optionalInt(payload.expected_version, 'expected_version', 0);
	const generation = optionalInt(payload.generation, 'generation', 0);
	const holder =
		payload.holder === undefined ? undefined : requireStringField(payload.holder, 'holder');
	const actorOwner = optionalActorOwner(payload.actor_owner);
	return {
		table,
		...(routing ? { routing } : {}),
		set_at: setAt,
		operation,
		...(version !== undefined ? { version } : {}),
		...(expectedVersion !== undefined ? { expected_version: expectedVersion } : {}),
		...(generation !== undefined ? { generation } : {}),
		...(holder !== undefined ? { holder } : {}),
		...(actorOwner !== undefined ? { actor_owner: actorOwner } : {})
	};
}

export function validateRouteQuery(payload: Record<string, unknown>): ModelRouteQuery {
	if (payload.task_type !== undefined && !allowedTaskTypes.has(String(payload.task_type))) {
		throw new TrackerHubInputError(400, 'invalid task_type');
	}
	if (payload.title !== undefined && typeof payload.title !== 'string') {
		throw new TrackerHubInputError(400, 'invalid title');
	}
	if (payload.project !== undefined && typeof payload.project !== 'string') {
		throw new TrackerHubInputError(400, 'invalid project');
	}
	return {
		task_type: payload.task_type as ModelStatusTaskType | undefined,
		title: payload.title as string | undefined,
		project: payload.project as string | undefined,
		live_deploy: Boolean(payload.live_deploy),
		map_work: Boolean(payload.map_work)
	};
}
