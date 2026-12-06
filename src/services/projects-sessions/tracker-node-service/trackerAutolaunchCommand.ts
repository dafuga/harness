// @harness-uid u_gvqtr5mdwv
import {
	outgoingDraftPath,
	outgoingDraftSubPath
} from '../tracker-outgoing-draft-service/outgoingDraftAgentApi';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerSupervisorService } from '../TrackerSupervisorService';
import { trackerLaunchAwareItemResponse } from './confirmTrackerLaunch';
import { readTrackerNodeInspection } from './readTrackerNodeInspection';
import { trackerAgentRoute } from './trackerAgentRoute';

const commands = new Set(
	['pause', 'resume', 'clear-quota', 'prefer'].map((name) => '/autolaunch/' + name)
);

/** Routes without a fixed case: agents, launch switches, read-only inspections, then items. */
export function trackerCommandOrItemResponse(
	request: Request,
	path: string,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService
) {
	const agent = trackerAgentRoute(request, path, runtime);
	if (agent) return agent;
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
		if (path === '/autolaunch/pause' || path === '/autolaunch/resume')
			return Response.json(admin.pauseDue(path === '/autolaunch/pause'));
		const body = (await request.json().catch(() => null)) as { provider?: unknown } | null;
		if (path === '/autolaunch/prefer') return Response.json(admin.prefer(body));
		return Response.json(admin.clearQuota(body?.provider));
	} catch (error) {
		if (error instanceof Error && 'status' in error && typeof error.status === 'number')
			return Response.json({ error: error.message }, { status: error.status });
		throw error;
	}
}
