import type { OverviewSnapshot } from '../../reports/src/lib/projects-sessions/project-overview/projectOverview.types';
import { HostedHttpAdapter } from '../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../src/adapters/networking-security/NativeSessionAdapter';
import { NativeAuthService } from '../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { CommentOutboxService } from '../src/services/projects-sessions/CommentOutboxService';
import { vi } from 'vitest';
import type { localFixture } from './local-transport-fixture';

/** Synthetic snapshots: the local tracker reads one computer, the Hub answers for another. */
const item = {
	id: 'fixture-item-1',
	title: 'Synthetic item',
	status: 'in_progress',
	updatedAt: '2026-11-20T09:00:00.000Z',
	due: null,
	live: false,
	stale: false
};
const project = (agent: string) => ({
	agent,
	state: 'quiet' as const,
	liveSessions: 0,
	counts: { open: 0, in_progress: 1, blocked: 0, done: 0 },
	items: [item as never],
	attention: null,
	blocked: null,
	milestone: null,
	updatedAt: '2026-11-20T09:00:00.000Z'
});
function overview(projectName: string, computer: string): OverviewSnapshot {
	return {
		status: 'ready',
		projects: [project(projectName)],
		machines: [{ name: computer, status: 'ok' }],
		liveSessions: 0
	};
}
export const local = overview('local-project', 'local-computer');
export const hubOverview = overview('hub-project', 'hub-computer');

export const origin = 'https://hub.example.invalid';
const credential = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
export const overviewPath = origin + '/api/tracker-overview';

/**
 * A synthetic connection to the Hub. The store is a native session with a generation counter; a
 * test may change it while the overview is in flight, as a sign-out or account switch would.
 */
export function connection(answer: {
	status?: number;
	body?: unknown;
	signedIn?: boolean;
	unreachable?: boolean;
	switchDuringRead?: boolean;
}) {
	const store = {
		generation: 0,
		available: () => true,
		read: vi.fn(async () => (answer.signedIn === false ? null : credential)),
		save: vi.fn(),
		clear: vi.fn(),
		invalidate: vi.fn()
	};
	const overviewRequests: { method: string; url: string; body: unknown }[] = [];
	const transport = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		if (answer.unreachable) throw new TypeError('synthetic network failure');
		if (url.endsWith('/api/auth/status'))
			return Response.json({
				actor: {
					id: 'google:owner',
					name: 'Owner',
					email: 'owner@example.invalid',
					emailVerified: true
				}
			});
		overviewRequests.push({ method: init?.method ?? 'GET', url, body: init?.body ?? null });
		if (answer.switchDuringRead) store.generation++;
		return Response.json(answer.body ?? hubOverview, { status: answer.status ?? 200 });
	});
	const http = new HostedHttpAdapter({
		origin,
		credentials: () => store.read(),
		fetch: transport as unknown as typeof fetch
	});
	const service = new NativeAuthService({
		origin,
		http,
		store: store as unknown as NativeSessionAdapter,
		open: vi.fn(async () => {})
	});
	return { service, overviewRequests };
}

export function connectHubWindow(
	f: Awaited<ReturnType<typeof localFixture>>,
	auth: NativeAuthService
) {
	const shared = {
		registry: f.registry,
		arbiter: f.arbiter,
		providers: f.providers,
		renderMockups: f.renderMockups,
		outbox: new CommentOutboxService(),
		auth
	};
	return f.connect(f.window({ shared }));
}
