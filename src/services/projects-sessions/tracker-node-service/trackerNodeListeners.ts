// @harness-uid u_gvqtr5mdwv
import { trackerWatchdogResponse } from './trackerWatchdogResponse';
import { trackerQuotaUsageResponse } from './trackerQuotaUsageResponse';
import { reportDuplicateAdd } from './trackerDuplicateAdd';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerSupervisorService } from '../TrackerSupervisorService';
import { takeTrackerBackupNow } from '../tracker-backup-service/takeTrackerBackupNow';
import { trackerCommandOrItemResponse } from './trackerAutolaunchCommand';
import { stopTrackerRun } from './confirmTrackerLaunch';
import { extendTrackerSlowRequest } from './extendTrackerSlowRequest';
import { trackerAdapterRoute } from './trackerAdapterRoutes';
import { serveTrackerChanges } from '../tracker-change-feed/serveTrackerChanges';
import {
	coordinateTrackerRequest,
	trackerNodeStatus,
	trackerNodeStatusPayload,
	trackerNodeSync
} from './trackerNodeStatusRoutes';

export { trackerNodeStatusPayload, trackerNodeSync };

const host = '127.0.0.1';
const nativePrefix = '/native/v1';

export function bindTrackerListener(
	port: number,
	type: 'api' | 'sync',
	signal: AbortSignal,
	handle: (request: Request) => Promise<Response> | Response
) {
	const pending = new Set<Promise<Response>>();
	const listener = Bun.serve({
		hostname: host,
		port,
		reusePort: false,
		idleTimeout: type === 'sync' ? 70 : 30,
		fetch(request, server) {
			const origin = `http://${host}:${server.port}`;
			if (!allowedLocalRequest(request, origin, type))
				return Response.json({ error: 'loopback request required' }, { status: 403 });
			if (signal.aborted) return unavailable();
			if (type === 'api') extendTrackerSlowRequest(request, server);
			const lifetime = AbortSignal.any([signal, request.signal]);
			const work = Promise.resolve()
				.then(() => handle(new Request(request, { signal: lifetime })))
				.catch(() => Response.json({ error: 'Tracker request failed' }, { status: 503 }))
				.finally(() => pending.delete(work));
			pending.add(work);
			return work;
		}
	});
	return {
		port: listener.port ?? port,
		async close() {
			await listener.stop(true);
			await Promise.allSettled(pending);
		}
	};
}

function allowedLocalRequest(request: Request, origin: string, type: 'api' | 'sync'): boolean {
	const incoming = request.headers.get('origin');
	if (type === 'sync') return incoming === null;
	return request.headers.get('host') === origin.slice(7) && (!incoming || incoming === origin);
}

export function unavailable(): Response {
	return Response.json({ error: 'Tracker service is not ready' }, { status: 503 });
}

export function trackerNodeApi(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	const url = new URL(request.url);
	if (url.pathname.startsWith(nativePrefix + '/')) {
		return trackerNativeApi(request, runtime, supervisor, checkpoint);
	}
	return trackerCompatibleApi(request, runtime, supervisor, checkpoint);
}

function trackerNativeApi(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	if (
		request.headers.get('x-harness-tracker-node') !== runtime.store.node ||
		request.headers.get('x-harness-tracker-role') !== runtime.role
	) {
		return Response.json({ error: 'Tracker node or role does not match' }, { status: 409 });
	}
	const url = new URL(request.url);
	url.pathname = url.pathname.slice(nativePrefix.length);
	return trackerCompatibleApi(new Request(url, request), runtime, supervisor, checkpoint);
}

function localJournalAllowed(method: string, path: string): boolean {
	if (method === 'GET')
		return /^\/(?:items|digest)(?:\/|$)/.test(path) || path === '/projects' || path === '/runs';
	return method === 'POST' && /^\/items\/[^/]+\/unlaunch(?:-never)?$/.test(path);
}

function trackerCompatibleApi(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	const path = new URL(request.url).pathname;
	const selected = ['/health', '/status', '/changes', '/sync'].includes(path)
		? runtime
		: (supervisor.jobRuntime(path) ??
			(localJournalAllowed(request.method, path) ? runtime : undefined));
	if (!selected) return unavailable();
	return route(request, selected, supervisor, checkpoint);
}

function route(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	checkpoint: string
) {
	const path = new URL(request.url).pathname;
	switch (`${request.method} ${path}`) {
		case 'POST /items':
			return reportDuplicateAdd(runtime.items.handle(request), runtime.store, runtime.now);
		case 'POST /coordination/claim':
		case 'POST /coordination/landing':
			return coordinateTrackerRequest(
				request,
				runtime,
				path.endsWith('/claim') ? 'claim' : 'landing'
			);
		case 'GET /health':
			return Response.json({
				app: 'tracker',
				version: 'harness-native',
				ok: true,
				pid: process.pid,
				node: runtime.store.node,
				role: runtime.role
			});
		case 'GET /status':
			return trackerNodeStatus(runtime, supervisor, checkpoint);
		case 'GET /changes':
			return serveTrackerChanges(request, runtime.store);
		case 'POST /backup/now':
			return takeTrackerBackupNow(runtime.backups);
		default:
			return (
				trackerAdapterRoute(request, runtime) ??
				trackerOperationalApi(request, runtime, supervisor, path)
			);
	}
}

function trackerOperationalApi(
	request: Request,
	runtime: TrackerNativeRuntimeService,
	supervisor: TrackerSupervisorService,
	path: string
) {
	switch (`${request.method} ${path}`) {
		case 'GET /quota-usage':
			return trackerQuotaUsageResponse(runtime.fleetSamples?.() ?? []);
		case 'GET /watchdog/dry-run':
		case 'GET /needs-attention':
		case 'GET /watchdog/alerts':
		case 'POST /watchdog/ack':
			return trackerWatchdogResponse(request, path, runtime);
		case 'POST /stop':
			return stopTrackerRun(request, runtime);
		case 'POST /sync':
			runtime.kickLinks();
			return Response.json({ ok: true });
		default:
			return trackerCommandOrItemResponse(request, path, runtime, supervisor);
	}
}
