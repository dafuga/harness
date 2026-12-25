// @harness-uid u_vtxjzqgnss
// A persisted query. Only the server supplies the session, scope and resolver.
import { z } from 'zod';
import { plansCollection } from '../packages/hub/src/components/projects-sessions/HubPlansCollection.model';
import type { Principal } from '../packages/engine/src/index';
import { readRecords } from './DesignFactory.plansFixture';
const resolvePlans = plansCollection.resolvePreview('mock-owner');
export function resolveQuery(
	request: Parameters<typeof resolvePlans>[0],
	principal: Principal | null,
	read: () => Promise<ReturnType<typeof readRecords> | undefined>
) {
	return resolvePlans(request, principal, async () => readRecords(await read()));
}

// Only the fixture adapter knows the prototype's abbreviated keys or example numbers.
const seedRow = z.object({
	id: z.string(),
	p: z.string(),
	m: z.string(),
	t: z.string(),
	s: z.enum(['needs', 'doing', 'todo']),
	d: z.string(),
	st: z.array(z.tuple([z.string(), z.number()])),
	mapOf: z.string().optional(),
	proto: z.string().optional(),
	cm: z.array(z.unknown()).optional(),
	shots: z.array(z.unknown()).optional(),
	tl: z.string().optional()
});
export function seedRows(input: z.input<typeof seedRow>[]) {
	return z
		.array(seedRow)
		.parse(input)
		.map((p) => ({
			id: p.id,
			project: p.p,
			model: p.m,
			title: p.t,
			state: p.s,
			description: p.d,
			steps: p.st,
			stepProgress: { total: p.st.length, done: p.st.filter(([, n]) => n === 1).length },
			hasMap: Boolean(p.mapOf),
			ticketProgress: p.mapOf ? { total: 9, done: 4, working: 2, blocked: 1 } : null,
			prototypeReady: Boolean(p.proto),
			hasTimeline: Boolean(p.tl),
			reviewCount: p.id === 'p1' ? 2 : 0,
			commentCount: p.cm?.length ?? 0,
			screenshotCount: p.shots?.length ?? 0
		}));
}
