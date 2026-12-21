import { trackerMuseBudget } from '../../../utils/projects-sessions/trackerMuseBudget';
import { readItemBody } from '../tracker-local-api-service/trackerLocalItemMutation';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerSupervisorService } from '../TrackerSupervisorService';

export function trackerNodeStatusPayload(
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	runtime = supervisor.jobRuntime('/status') ?? runtime;
	return {
		...supervisor.status(),
		muse_quota: trackerMuseBudget(runtime.now()),
		native: {
			checkpoint,
			watchdog: runtime.watchdog ? 'configured' : 'external process ports required',
			cos_watchdog_tick: runtime.watchdog?.chiefOfStaff
				? 'configured'
				: 'external scheduler required',
			provider_runner: runtime.scheduler ? 'configured' : 'disabled',
			job_runner: runtime.recurring?.status().enabled ? 'configured' : 'disabled',
			adapter_runner: runtime.adapter ? 'configured' : 'disabled',
			host_effects_held: runtime.hostEffectsHeld,
			notification_tick: Boolean(runtime.notifications),
			recurrence_tick: Boolean(runtime.recurring)
		}
	};
}

export function trackerNodeStatus(
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	return Response.json(trackerNodeStatusPayload(runtime, supervisor, checkpoint));
}

export function trackerNodeSync(request: Request, runtime: TrackerNativeRuntimeService) {
	const url = new URL(request.url);
	if (!runtime.sync || !url.pathname.startsWith('/sync/'))
		return Response.json({ error: 'no route' }, { status: 404 });
	return runtime.sync.handle({
		method: request.method,
		pathAndQuery: url.pathname + url.search,
		headers: request.headers,
		body: request.body,
		signal: request.signal
	});
}

export async function coordinateTrackerRequest(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	action: 'claim' | 'landing'
) {
	const port = runtime.coordination;
	try {
		const reply = await port[action](await readItemBody(request));
		return Response.json(reply, { status: reply.allowed || action === 'landing' ? 200 : 409 });
	} catch {
		return Response.json(
			{ error: 'Invalid or unavailable Tracker coordination request' },
			{ status: 400 }
		);
	}
}
