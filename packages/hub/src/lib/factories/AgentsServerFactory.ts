import { z } from 'zod';
import type { HubApiFactoryHandler } from './hubApiFactoryDispatch.types';

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/);
const action = z.enum(['start', 'pause', 'resume', 'status']);
const request = z.strictObject({
	actor: id,
	account: id,
	task: id,
	host: id,
	correlation: id,
	run: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}#[1-9]\d{0,18}$/),
	action
});
type Intent = z.infer<typeof request>;
type Authority = Omit<Intent, 'action'> & {
	allowed: readonly Intent['action'][];
	online: boolean;
	state: 'ready' | 'running' | 'paused' | 'stalled';
	position: number;
};
type Host = (intent: Readonly<Intent & { position: number }>) => Promise<unknown>;
const receipt = request.extend({
	position: z.number().int().nonnegative(),
	state: z.enum(['running', 'paused', 'stalled', 'failed'])
});
const required = { start: ['ready'], pause: ['running'], resume: ['paused', 'stalled'] } as const;
const success = { start: 'running', pause: 'paused', resume: 'running' } as const;

/** Only session membership uses the legacy route. Keep owner resolution and writes in Home. */
export function agentsRoute(dispatch: HubApiFactoryHandler): HubApiFactoryHandler {
	return async (event) => {
		const url = new URL(event.request.url);
		if (
			url.pathname !== '/api/hub-home/agents' ||
			url.search ||
			!['POST', 'DELETE'].includes(event.request.method)
		)
			return Response.json(
				{ error: 'not-found' },
				{ status: 404, headers: { 'Cache-Control': 'private, no-store' } }
			);
		return dispatch(event);
	};
}

/** Authority comes from the authenticated handler and current run, never from the body.
 * Only the bound host adapter may supply a receipt. It owns IO and correlation deduplication.
 */
export async function AgentsServerFactory(body: unknown, scope: Authority, host: Host) {
	const parsed = request.safeParse(body);
	if (!parsed.success) return { status: 'denied' } as const;
	const intent = parsed.data;
	const { actor, account, task, run, action, position } = { ...intent, position: scope.position };
	if (
		actor !== scope.actor ||
		account !== scope.account ||
		task !== scope.task ||
		run !== scope.run ||
		intent.host !== scope.host ||
		intent.correlation !== scope.correlation ||
		!run.startsWith(scope.host + '#') ||
		!scope.allowed.includes(action) ||
		!Number.isSafeInteger(position) ||
		position < 0
	)
		return { status: 'denied' } as const;
	if (action !== 'status' && !required[action].some((state) => state === scope.state))
		return { status: 'denied' } as const;
	if (!scope.online)
		return { status: 'waiting-for-computer', host: scope.host, run, position } as const;
	if (scope.state === 'stalled' && action === 'status')
		return { status: 'stalled', run, position } as const;
	try {
		const result = receipt.safeParse(await host(Object.freeze({ ...intent, position })));
		if (!result.success || !matches(intent, result.data, position))
			return { status: 'unconfirmed' } as const;
		return { status: result.data.state, run, position: result.data.position } as const;
	} catch {
		return { status: 'unavailable' } as const;
	}
}

function matches(intent: Intent, result: z.infer<typeof receipt>, position: number) {
	return (
		request.keyof().options.every((key) => result[key] === intent[key]) &&
		result.position >= position &&
		(intent.action === 'status' ||
			result.state === 'failed' ||
			result.state === 'stalled' ||
			result.state === success[intent.action])
	);
}
