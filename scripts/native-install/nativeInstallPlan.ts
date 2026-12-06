// @harness-uid u_yo34lp5jui
import { z } from 'zod';

const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/);
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const fields = {
	id: name,
	computer: name,
	artifact: z.string().startsWith('/'),
	signature: sha,
	rollback: z.string().min(1)
};
const command = z.tuple([z.string().startsWith('/')]).rest(z.string());
const target = z.discriminatedUnion('kind', [
	z.object({ ...fields, kind: z.literal('mac'), activate: command }),
	z.object({
		...fields,
		kind: z.literal('tracker'),
		activate: command,
		checksums: z.string().regex(/^[0-9a-f]{64}$/),
		rollbackFrom: sha.optional()
	}),
	z.object({
		...fields,
		kind: z.literal('iphone'),
		computer: z.literal('daniel-primary-mbp'),
		device: z
			.string()
			.uuid()
			.transform((value) => value.toLowerCase()),
		build: z.string().regex(/^\d{14}$/)
	})
]);

export const nativeInstallPlan = z
	.object({
		id: name,
		revision: sha,
		owner: z.string().trim().min(1),
		approval: z.string().trim().min(1),
		primaryFirst: name.optional(),
		targets: z.array(target).min(1)
	})
	.refine((plan) => new Set(plan.targets.map(({ id }) => id)).size === plan.targets.length, {
		message: 'Target IDs must be unique.'
	})
	.refine(
		(plan) =>
			!plan.primaryFirst ||
			plan.targets.some(
				(target) =>
					target.id === plan.primaryFirst &&
					target.computer === 'daniel-primary-mbp' &&
					target.kind !== 'iphone'
			),
		{ message: 'The first target must be a primary Mac activation.' }
	);
