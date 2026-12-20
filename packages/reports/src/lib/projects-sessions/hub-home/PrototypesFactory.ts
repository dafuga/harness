import { z } from 'zod';
const scope = z.strictObject({
	projectId: z.uuid(),
	branch: z
		.string()
		.trim()
		.min(1)
		.max(255)
		.refine((b) => b !== 'harness-evidence'),
	commit: z.string().regex(/^[a-f0-9]{40}$/),
	version: z.string().regex(/^v\d{3,}$/)
});
const write = scope.extend({ requestId: z.uuid(), preview: z.string().regex(/^[a-f0-9]{64}$/) });
const fraction = z.number().min(0).max(1);
const target = z.strictObject({
	imageSha256: z.string().regex(/^[a-f0-9]{64}$/),
	state: z.string().trim().min(1).max(200),
	viewport: z.enum(['desktop', 'tablet', 'mobile', 'diagram']),
	region: z
		.strictObject({
			x: fraction,
			y: fraction,
			width: fraction.positive(),
			height: fraction.positive()
		})
		.refine((r) => r.x + r.width <= 1 && r.y + r.height <= 1)
});
const action = z.discriminatedUnion('action', [
	write.extend({
		action: z.literal('comment'),
		threadId: z.uuid().optional(),
		target: target.optional(),
		text: z.string().trim().min(1).max(12000)
	}),
	write.extend({
		action: z.literal('apply'),
		approved: z.literal(true),
		threadId: z.uuid(),
		provider: z.enum(['codex', 'claude']),
		model: z.string().trim().min(1).max(120)
	})
]);

/** The selected reusable part is the plan's registered unit, never its display name. */
export class PrototypesFactory {
	static readonly target = target;
	static readonly scope = scope;
	static readonly action = action;
	static readonly part = z
		.string()
		.max(120)
		.regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/);

	constructor(private readonly send: typeof fetch = globalThis.fetch.bind(globalThis)) {}

	/** Never replay an uncertain write or follow a redirect with a comment. */
	preview(plan: string, selection: z.input<typeof scope>) {
		const query = new URLSearchParams(scope.parse(selection));
		return this.send('/api/prototypes/' + PrototypesFactory.part.parse(plan) + '?' + query, {
			cache: 'no-store',
			redirect: 'error',
			credentials: 'same-origin'
		});
	}

	submit(plan: string, change: z.input<typeof action>) {
		return this.send('/api/prototypes/' + PrototypesFactory.part.parse(plan), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(action.parse(change)),
			credentials: 'same-origin',
			redirect: 'error'
		});
	}
}
