// @harness-uid u_g7kdpz7bel
import { classifyTrackerTask } from '../../../utils/agents-providers/classifyTrackerTask';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { trackerTaskType } from '../../../utils/agents-providers/trackerTaskType';
import type { TrackerModelIncident } from '../../../utils/agents-providers/trackerModelIncident.types';
import { containsTrackerSecret } from '../../../utils/projects-sessions/sanitizeTrackerText';
import { trackerBrief } from '../../../utils/projects-sessions/trackerBrief';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import type { ResolvedIncidentTarget } from './recordTrackerModelIncident.types';
import { readActor } from './trackerLocalActor';
import { readItemBody } from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';

const nodeRunRef = /^([a-z0-9._-]+)[#:]([1-9][0-9]*)$/i;
const bareRunRef = /^#?([1-9][0-9]*)$/;

export function isModelIncidentRequest(request: Request, parts: string[]): boolean {
	return (
		request.method === 'POST' &&
		parts.length === 2 &&
		parts[0] === 'models' &&
		parts[1] === 'incident'
	);
}

/** Record a model quality incident on an item or run, replicating it through the journal. */
export async function recordTrackerModelIncident(
	request: Request,
	dependencies: TrackerLocalApiDependencies
): Promise<Response> {
	const body = await readItemBody(request);
	const target = nonEmpty(body.target);
	const summary = nonEmpty(body.summary);
	if (!target) throw trackerItemError('incident target (<run|item>) is required');
	if (!summary) throw trackerItemError('incident description is required');
	if (containsTrackerSecret(summary))
		throw trackerItemError('incident text appears to contain a secret; redact it before recording');
	const resolved = resolveTarget(target, dependencies);
	const reportedBy = nonEmpty(body.by) ?? readActor(request.headers) ?? dependencies.store.node;
	const reportedAt = new Date(dependencies.options.now?.() ?? Date.now()).toISOString();
	const payload = buildIncidentPayload(resolved, body, dependencies, {
		reportedBy,
		reportedAt,
		summary
	});
	const op = dependencies.store.appendLocal({
		itemId: resolved.itemId,
		actor: reportedBy,
		fields: { 'model_incident+': payload, 'note+': formatIncidentNote(payload) }
	});
	const incident: TrackerModelIncident = { id: op.op_id, item_id: resolved.itemId, ...payload };
	return trackerResponse(201, incident);
}

function resolveTarget(
	target: string,
	{ items, options, store }: TrackerLocalApiDependencies
): ResolvedIncidentTarget {
	const foundRun = findRunTarget(target, options.runs, store.node);
	if (foundRun) return { itemId: foundRun.item_id, run: foundRun };
	const item = items.resolve(target);
	const itemRuns = options.runs?.list({ itemId: item.id }) ?? [];
	return { itemId: item.id, run: itemRuns.at(-1) };
}

function findRunTarget(
	target: string,
	runs: TrackerLocalApiDependencies['options']['runs'],
	localNode: string
): TrackerListedRun | undefined {
	if (!runs) return undefined;
	const qualified = nodeRunRef.exec(target);
	if (qualified) {
		const match = runs.runsById(Number(qualified[2]), qualified[1])[0];
		if (!match) throw trackerItemError(`run ${target} not found`, 404);
		return match;
	}
	const bare = bareRunRef.exec(target);
	if (!bare) return undefined;
	const matches = runs.runsById(Number(bare[1]));
	if (!matches.length) throw trackerItemError(`run #${bare[1]} not found`, 404);
	if (matches.length === 1) return matches[0];
	const local = matches.find((run) => run.node === localNode);
	if (local) return local;
	const names = matches.map((run) => `${run.node}#${run.id}`).join(', ');
	throw trackerItemError(
		`run #${bare[1]} matches multiple computers (${names}); specify <computer>#<id>`,
		409
	);
}

function buildIncidentPayload(
	{ itemId, run }: ResolvedIncidentTarget,
	body: Record<string, unknown>,
	{ items, store, options }: TrackerLocalApiDependencies,
	meta: { reportedBy: string; reportedAt: string; summary: string }
) {
	const item = items.get(itemId);
	const modelInput = { ...item, brief: trackerBrief(item.notes_log) };
	const identity = resolveModelIdentity(itemId, body, {
		run,
		itemModel: item.model,
		cfg: options.ladderConfig
	});
	return {
		run_id: run?.id ?? null,
		computer: nonEmpty(body.computer) ?? run?.node ?? item.computer ?? store.node,
		...identity,
		kind: nonEmpty(body.kind) ?? run?.kind ?? classifyTrackerTask(modelInput),
		task_type: trackerTaskType(modelInput),
		summary: meta.summary,
		reported_by: meta.reportedBy,
		reported_at: meta.reportedAt
	};
}

function resolveModelIdentity(
	itemId: string,
	body: Record<string, unknown>,
	context: {
		run?: TrackerListedRun;
		itemModel?: string | null;
		cfg: TrackerLocalApiDependencies['options']['ladderConfig'];
	}
) {
	const explicitModel = nonEmpty(body.model);
	const modelSpec = firstDefined(explicitModel, context.run?.model, context.itemModel);
	if (!modelSpec) throw trackerItemError(`no run or model found for ${itemId}; pass --model`, 400);
	const parsed = parseModelOverride(modelSpec, context.cfg);
	return combineModelIdentity(modelSpec, explicitModel, body, { run: context.run, parsed });
}

function combineModelIdentity(
	modelSpec: string,
	explicitModel: string | undefined,
	body: Record<string, unknown>,
	{
		run,
		parsed
	}: { run?: TrackerListedRun; parsed?: { id: string; model: string; effort?: string | null } }
) {
	const preferredModel = explicitModel ? parsed?.model : run?.model;
	return {
		rung: firstDefined(run?.rung, parsed?.id, modelSpec) ?? modelSpec,
		model: firstDefined(preferredModel, parsed?.model, modelSpec) ?? modelSpec,
		effort: resolveEffort(body, run, parsed)
	};
}

function resolveEffort(
	body: Record<string, unknown>,
	run?: TrackerListedRun,
	parsed?: { effort?: string | null }
): string | null {
	return firstDefined(nonEmpty(body.effort), run?.effort, parsed?.effort) ?? null;
}

function firstDefined(...values: (string | null | undefined)[]): string | undefined {
	return values.find((value): value is string => Boolean(value));
}

function nonEmpty(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed || undefined;
}

function parseModelOverride(
	spec: string,
	cfg: TrackerLocalApiDependencies['options']['ladderConfig']
) {
	try {
		return parseTrackerModelSpec(spec, ladderFrom(cfg));
	} catch {
		return undefined;
	}
}

function formatIncidentNote(payload: ReturnType<typeof buildIncidentPayload>): string {
	const model = payload.effort ? `${payload.model}:${payload.effort}` : payload.model;
	const source =
		payload.run_id != null ? `${payload.computer}#${payload.run_id}` : payload.computer;
	return `Model quality incident: ${model} on ${payload.kind} (${source}, reported by ${payload.reported_by}) — ${payload.summary}`;
}
