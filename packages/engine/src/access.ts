import { z } from 'zod';
import type { FieldInfo, Principal } from './contracts.ts';

export function queryResolver(
	operation: string,
	schema: FieldInfo[],
	authorize: (principal: Principal) => boolean
) {
	if (
		!schema.length ||
		new Set(schema.map((f) => f.key)).size !== schema.length ||
		schema.some((f) => !f.grant || f.write !== 'never')
	)
		throw Error('Invalid field policies');
	const query = z.strictObject({
		operation: z.literal(operation),
		select: z
			.array(z.enum(schema.map((f) => f.key) as [string, ...string[]]))
			.min(1)
			.max(schema.length)
	});
	return async (
		request: unknown,
		principal: Principal | null,
		read: (actor: Principal) => Promise<readonly Record<string, unknown>[]>
	) => {
		const parsed = query.safeParse(request);
		if (!parsed.success) return { status: 400 } as const;
		const fields = schema.filter((f) => parsed.data.select.includes(f.key));
		if (!principal) return { status: 401 } as const;
		if (!authorize(principal) || fields.some((f) => !principal.grants.includes(f.grant)))
			return { status: 403 } as const;
		const rows = await read(principal);
		const data = rows.map((row) => Object.fromEntries(fields.map(({ key }) => [key, row[key]])));
		return { status: 200, data } as const;
	};
}

const keyName = z
	.string()
	.regex(/^[a-z][a-zA-Z0-9]{0,39}$/)
	.refine((k) => !Object.hasOwn(Object.prototype, k) && k !== 'prototype');
export const fieldPolicy = z.strictObject({
	name: keyName,
	location: z.enum(['client', 'account']),
	type: z.literal('boolean'),
	read: z.enum(['owner', 'ownerWithGrant']),
	write: z.enum(['ownerWithGrant', 'never'])
});
export const mutation = z.strictObject({
	target: keyName,
	update: z.enum(['toggle', 'on', 'off']),
	local: z.boolean(),
	save: z.boolean(),
	sendValue: z.boolean().default(false)
});
type Route = z.infer<typeof mutation> & { serverClick: string; serverChange: string };
export function checkRoute(plan: Route, field: z.infer<typeof fieldPolicy> | undefined) {
	if (!field || field.name !== plan.target) throw Error('Missing field permissions');
	if (
		field.location === 'client' &&
		(plan.save || plan.serverClick !== 'none' || plan.serverChange !== 'none' || plan.sendValue)
	)
		throw Error('Client-only field');
	if (plan.sendValue && (!plan.save || !plan.local))
		throw Error('Sending a value requires both destinations');
	if (plan.save && field.write === 'never') throw Error('Read-only field');
}
export function transport(operation: string, defaultControl: string) {
	const command = z.strictObject({
		value: z.boolean().optional(),
		control: z.string().default(defaultControl),
		operation: z.literal(operation),
		id: z.string().min(1).max(64),
		revision: z.number().int().nonnegative()
	});
	function envelope(
		plan: Route,
		control: string,
		view: Record<string, boolean>,
		revision: number,
		id: string
	) {
		if (!plan.save && plan.serverClick === 'none') return null;
		return command.parse({
			control,
			id,
			operation,
			revision,
			...(plan.sendValue ? { value: z.boolean().parse(view[plan.target]) } : {})
		});
	}
	function accept(plan: Route, field: z.infer<typeof fieldPolicy>, input: z.infer<typeof command>) {
		checkRoute(plan, field);
		if (
			field.location === 'client' ||
			(!plan.save && plan.serverClick === 'none') ||
			plan.sendValue !== (input.value !== undefined)
		)
			throw Error('Refused');
	}
	return { command, envelope, accept };
}

export function wireActions<T extends Route & { clientClick: string; clientChange: string }>(
	bindings: Record<string, T>,
	fields: unknown,
	controls: object,
	dependencies: Record<string, string>,
	modules: string[]
) {
	const policies = z.array(fieldPolicy).max(30).parse(fields);
	if (new Set(policies.map((f) => f.name)).size !== policies.length) throw Error('Duplicate field');

	const missing = new Map<string, Set<string>>();
	for (const [control, plan] of Object.entries(bindings)) {
		const field = policies.find((f) => f.name === plan.target);
		checkRoute(plan, field);
		if (!Object.hasOwn(controls, control)) throw Error('Unknown control');
		for (const name of [plan.clientClick, plan.clientChange, plan.serverClick, plan.serverChange]) {
			if (name === 'none') continue;
			if (!Object.hasOwn(dependencies, name)) throw Error('Unknown trigger');
			const id = dependencies[name]!;
			if (!modules.includes(id)) {
				if (!missing.has(id)) missing.set(id, new Set());
				missing.get(id)!.add(control);
			}
		}
	}
	const gaps = [...missing].map(([module, items]) => ({
		module,
		controls: [...items],
		test: module + ' contract'
	}));
	return { bindings, gaps, policies };
}
