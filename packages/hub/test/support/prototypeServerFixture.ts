import { expect, vi } from 'vitest';
import { PrototypesServerFactory } from '../../src/lib/factories/PrototypesServerFactory';
import { designFixture } from './designFixture';
import { actor, commit, project, unit } from './projectionFixture';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';

export const origin = 'https://fixture.example';
export const scope = { projectId: project.id, branch: 'feat/a/b', commit, version: 'v001' };
const url = origin + '/api/prototypes/' + unit.id + '?' + new URLSearchParams(scope);
export const comment = { action: 'comment', text: 'Widen the label' };
export const apply = { action: 'apply', approved: true, provider: 'codex', model: 'fixture-model' };

export async function prototypeFixture(approved = true) {
	const f = await designFixture();
	if (approved)
		f.files.set(
			f.path + '/designs/approvals/fixture.json',
			f.json({
				id: crypto.randomUUID(),
				unitId: unit.id,
				version: scope.version,
				images: f.design.images,
				contractHash: f.plan.contractHash,
				approvedAt: f.plan.createdAt,
				notesSha256: null
			})
		);
	const execute = vi.fn().mockResolvedValue({ runId: 'run' });
	const runtime: HubApiRuntime = {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => ({ api: f.api, projection: f.projection }),
		agent: { available: async () => true, execute, revoke: async () => {} }
	};
	const factory = new PrototypesServerFactory(runtime);
	const get = () => factory.serve(new Request(url), unit.id);
	const preview = async () => {
		const r = await get();
		expect(r.status).toBe(200);
		return ((await r.json()) as { preview: string }).preview;
	};
	const post = (body: object, from = origin) =>
		factory.serve(
			new Request(url, {
				method: 'POST',
				headers: { origin: from, 'content-type': 'application/json' },
				body: JSON.stringify({ ...scope, requestId: crypto.randomUUID(), ...body })
			}),
			unit.id
		);
	const start = async () => {
		const r = await post({ ...comment, preview: await preview() });
		expect(r.status).toBe(201);
		return { threadId: f.records.threads[0].id, preview: await preview() };
	};
	return { ...f, get, post, start, preview, runtime, execute };
}
