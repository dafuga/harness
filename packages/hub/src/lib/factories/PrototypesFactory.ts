import { z } from 'zod';
import type { CommittedThread } from 'collaboration';
import type { ComponentManifest } from '../../../../../src/core/unitTypes';
import { hubMessages } from '../../utils/networking-security/hubThreads';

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
const action = z.discriminatedUnion('action', [
	write.extend({
		action: z.literal('comment'),
		threadId: z.uuid().optional(),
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

	static consumers(part: string, units: ComponentManifest[]) {
		const reverse = new Map<string, Set<string>>();
		for (const unit of units) {
			const inputs = [...unit.dependencies.map((d) => d.unit), ...(unit.composition?.uses ?? [])];
			for (const input of inputs) {
				const owners = reverse.get(input) ?? new Set<string>();
				owners.add(unit.id);
				reverse.set(input, owners);
			}
		}
		const seen = new Set([part]);
		for (const id of seen) for (const owner of reverse.get(id) ?? []) seen.add(owner);
		seen.delete(part);
		return [...seen].sort();
	}

	static threads(rows: CommittedThread[], part: string, s: z.infer<typeof scope>) {
		return rows
			.filter(
				({ projectId, anchor: a }) =>
					projectId === s.projectId &&
					a.entityId === part &&
					a.branch === s.branch &&
					a.commit === s.commit &&
					a.version === s.version &&
					!a.imageSha256
			)
			.map((row) => ({ id: row.id, messages: hubMessages(row) }));
	}
}
