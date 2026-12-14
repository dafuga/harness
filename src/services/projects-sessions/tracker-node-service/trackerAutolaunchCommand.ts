// @harness-uid u_gvqtr5mdwv
import {
	outgoingDraftPath,
	outgoingDraftSubPath
} from '../tracker-outgoing-draft-service/outgoingDraftAgentApi';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerSupervisorService } from '../TrackerSupervisorService';
import { trackerLaunchAwareItemResponse } from './confirmTrackerLaunch';
import { readTrackerNodeInspection } from './readTrackerNodeInspection';

const commands = new Set(
	['pause', 'resume', 'clear-quota', 'prefer'].map((name) => '/autolaunch/' + name)
);

/** Routes without a fixed case: launch switches, read-only inspections, then items. */
export function trackerCommandOrItemResponse(
	request: Request,
	path: string,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService
) {
	if (outgoingDraftSubPath(path, outgoingDraftPath) !== undefined)
		return runtime.outgoingDrafts.route(request);
	if (request.method === 'POST' && commands.has(path))
		return runTrackerAutolaunchCommand(request, path, runtime);
	const inspection =
		request.method === 'GET' ? readTrackerNodeInspection(path, runtime, supervisor) : undefined;
	return inspection ?? trackerLaunchAwareItemResponse(request, runtime);
}

async function runTrackerAutolaunchCommand(
	request: Request,
	path: string,
	{ admin }: TrackerNativeRuntimeService
): Promise<Response> {
	try {
		const body = (await request.json().catch(() => null)) as { provider?: unknown } | null;
		return Response.json(autolaunchCommandResult(path, body, admin));
	} catch (error) {
		if (error instanceof Error && 'status' in error && typeof error.status === 'number')
			return Response.json({ error: error.message }, { status: error.status });
		throw error;
	}
}

function autolaunchCommandResult(
	path: string,
	body: { provider?: unknown } | null,
	admin: TrackerNativeRuntimeService['admin']
) {
	if (path === '/autolaunch/pause' || path === '/autolaunch/resume') {
		const paused = path === '/autolaunch/pause';
		return body?.provider !== undefined
			? admin.pauseProvider(body, paused)
			: admin.pauseDue(paused);
	}
	return path === '/autolaunch/prefer' ? admin.prefer(body) : admin.clearQuota(body?.provider);
}
