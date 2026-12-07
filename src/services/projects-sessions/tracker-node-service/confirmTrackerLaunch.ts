// @harness-uid u_gvqtr5mdwv
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { setTimeout as delay } from 'node:timers/promises';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	canonicalNode,
	trackerCloudNode
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { trackerMachineSample } from '../tracker-native-runtime-service/nativeTrackerLinks';

const confirmationMs = 20_000;

export function trackerLaunchAwareItemResponse(
	request: Request,
	runtime: TrackerNativeRuntimeService
) {
	const response = runtime.items.handle(request);
	const { pathname, searchParams } = new URL(request.url);
	return request.method === 'POST' &&
		/^\/items\/[^/]+\/launch$/.test(pathname) &&
		searchParams.get('outcome') === 'run'
		? confirmTrackerLaunch(response, runtime, request.signal)
		: response;
}

/** Confirm the persisted intent without executing a second launch or cancelling a held request. */
async function confirmTrackerLaunch(
	write: Promise<Response>,
	runtime: TrackerNativeRuntimeService,
	signal: AbortSignal
): Promise<Response> {
	const response = await write;
	if (!response.ok) return launchRefusal(response);
	const request = (await response.json()) as TrackerItem;
	if (!request.auto)
		return Response.json({ error: 'launch request was not recorded' }, { status: 409 });
	const { store } = runtime;
	const items = new TrackerItemReadRepository(store.database);
	const runs = new TrackerRunReadRepository(store.database, store.node);
	let node = launchNode(runtime, request);
	const deadline = performance.now() + confirmationMs;
	while (performance.now() < deadline) {
		const item = items.getStored(request.id);
		node = launchNode(runtime, item);
		const run = runs
			.list({ itemId: item.id })
			.filter(
				(candidate) =>
					candidate.auto_token === request.auto &&
					(candidate.node === node ||
						(node === trackerCloudNode && candidate.launch_target === trackerCloudNode))
			)
			.at(-1);
		if (run && run.state !== 'queued') return launchRunResponse(item, run);
		if (item.deleted || item.auto !== request.auto)
			return Response.json(
				{
					error: 'launch request was withdrawn or replaced',
					launch_state: 'refused',
					launch_eta: null
				},
				{ status: 409 }
			);
		const hold = itemHold(item) ?? launchHold(runtime, item, node);
		if (hold) return pendingResponse(hold, node, item.id, 409);
		await delay(250, undefined, { signal });
	}
	return pendingResponse('no run confirmation within 20 seconds', node, request.id, 504);
}

async function launchRefusal(response: Response) {
	if (response.status >= 500) return response;
	const refusal = await response.json();
	return Response.json(
		{ ...refusal, launch_state: 'refused', launch_eta: null },
		{ status: response.status, headers: response.headers }
	);
}

function launchNode(runtime: TrackerNativeRuntimeService, item: TrackerItem) {
	const target = item.launch_target ?? item.computer;
	return target && target !== 'auto' ? canonicalNode(target, {}) : runtime.store.node;
}

function launchRunResponse(
	item: TrackerItem,
	run: ReturnType<TrackerRunReadRepository['list']>[number]
) {
	if (run.started_at != null && (run.state !== 'finished' || run.outcome === 'done'))
		return Response.json({
			...item,
			run,
			launch_state: 'started',
			launch_started_at: new Date(run.started_at).toISOString()
		});
	const hold = run.outcome === 'blocked' && item.auto === run.auto_token ? itemHold(item) : null;
	const failure = run.failure_reason ?? run.outcome ?? 'run finished before confirmation';
	const reason = hold ? `${hold} on ${run.node}` : `run #${run.id} on ${run.node}: ${failure}`;
	return Response.json(
		{
			error: `${reason}. Review with tracker show ${item.id}.`,
			run,
			launch_state: 'refused',
			launch_eta: null
		},
		{ status: 409 }
	);
}

function itemHold(item: TrackerItem) {
	if (item.kind !== 'task') return `item is a ${item.kind}; only tasks can launch`;
	if (item.every) return 'recurring item';
	if (isTrackerAwaitingAnswer(item)) return 'waiting on Daniel (flagged)';
	if (item.status !== 'open' && item.status !== 'in_progress') return `item is ${item.status}`;
	return null;
}

function launchHold(runtime: TrackerNativeRuntimeService, item: TrackerItem, node: string) {
	if (node === runtime.store.node)
		return runtime.scheduler
			? runnerHold(runtime.scheduler.runnerStatus(Infinity), item)
			: 'launcher disabled';
	const runner = remoteRunner(runtime, node);
	if (!runner && node === trackerCloudNode && runtime.scheduler)
		return runnerHold(runtime.scheduler.runnerStatus(Infinity), item);
	return runnerHold(runner, item);
}

function runnerHold(runner: ReturnType<typeof remoteRunner>, item: TrackerItem) {
	if (runner?.enabled === false) return 'launcher disabled';
	if (runner?.waiting_tokens?.[item.id] === item.auto) return runner?.waiting?.[item.id];
	return runner?.last_error;
}

function remoteRunner(runtime: TrackerNativeRuntimeService, node: string) {
	for (const value of runtime.fleetSamples?.() ?? []) {
		const sample = trackerMachineSample.safeParse(value).data;
		if (sample && runtime.now() - Date.parse(sample.at) <= 120_000 && matchesRemoteNode(sample, node))
			return sample.runner;
	}
	return undefined;
}

function matchesRemoteNode(
	sample: NonNullable<ReturnType<typeof trackerMachineSample.safeParse>['data']>,
	node: string
): boolean {
	return sample.node === node || (node === trackerCloudNode && Boolean(sample.runner.capacity?.cloud?.enabled));
}

function pendingResponse(reason: string, node: string, id: string, status: number) {
	return Response.json(
		{
			error: `Launch pending: ${reason} on ${node}. Start ETA unavailable. Check tracker show ${id}, or cancel with tracker unlaunch ${id}.`,
			launch_state: 'pending',
			launch_eta: null,
			reason,
			cancel: `tracker unlaunch ${id}`,
			computer: node
		},
		{ status }
	);
}

export async function stopTrackerRun(request: Request, runtime: TrackerNativeRuntimeService) {
	const target = new URL(request.url).searchParams.get('target');
	if (!target) return Response.json({ error: 'usage: tracker stop <run|item>' }, { status: 400 });
	if (!runtime.scheduler)
		return Response.json({ error: 'Tracker launcher is unavailable' }, { status: 409 });
	try {
		return Response.json(await runtime.scheduler.stop(target, request.signal));
	} catch (error) {
		if (
			error instanceof Error &&
			'status' in error &&
			typeof error.status === 'number' &&
			error.status >= 400 &&
			error.status < 500
		)
			return Response.json({ error: error.message }, { status: error.status });
		throw error;
	}
}
