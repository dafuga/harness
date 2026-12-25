// @harness-uid u_fnsxw5mqua
import { z } from 'zod';
import type { AccessDecision, AccessSession, AccessSettings } from './checkAccess.types';
import { moduleSettings } from './moduleSettings';

const pair = z
	.strictObject({
		kind: z.enum(['browser', 'native']).optional(),
		resource: z.literal('projects').optional()
	})
	.refine((value) => value.kind !== undefined || value.resource !== undefined);

const schema = z.discriminatedUnion('who', [
	z.strictObject({ who: z.enum(['owner', 'signed-in']), allow: z.array(pair).min(1) }),
	z.strictObject({ who: z.literal('public'), why: z.string().trim().min(1) })
]);

const refuse = (reason: Extract<AccessDecision, { allowed: false }>['reason']) =>
	({ allowed: false, reason }) as const;

/** Who may act. It never picks a status: the factory's replies map the reason. */
export function checkAccess(settings: AccessSettings) {
	const parsed = moduleSettings('check-access', schema, settings);
	return (session: AccessSession | null | undefined, ownerId?: string): AccessDecision => {
		if (parsed.who === 'public') return { allowed: true, actorId: '' };
		const { who, allow } = parsed;
		if (who === 'owner' && !ownerId?.trim()) return refuse('not-configured');
		if (!session) return refuse('no-session');
		// A session without a usable id is refused like a blank one, never thrown on.
		const id = typeof session.actor?.id === 'string' ? session.actor.id : '';
		if (who === 'owner' ? id !== ownerId : !id.trim()) return refuse('not-owner');
		const scoped = allow.some(
			(rule) =>
				(rule.kind === undefined || rule.kind === session.kind) &&
				(rule.resource === undefined || rule.resource === session.resource)
		);
		return scoped ? { allowed: true, actorId: id } : refuse('wrong-scope');
	};
}
