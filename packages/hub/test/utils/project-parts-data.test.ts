import { expect, test } from 'vitest';
import { projectPartsData } from '../../src/lib/projects-sessions/projectPartsData';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { actor, commit, outsider, project, projectionFixture, unit } from '../support/projectionFixture';

function fixtureRuntime(f: ReturnType<typeof projectionFixture>): HubApiRuntime {
	return {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => ({ api: f.api, projection: f.projection })
	};
}

test('projectPartsData resolves current commit when omitted and returns commit in every answer', async () => {
	const runtime = fixtureRuntime(projectionFixture());
	const data = projectPartsData(runtime, actor);

	const overview = await data.overview(project.id);
	expect(overview.commit).toBe(commit);
	expect(overview.overview).toMatchObject({ projectId: project.id, commit });

	const pages = await data.list(project.id, 'pages');
	expect(pages.commit).toBe(commit);
	expect(pages.kind).toBe('pages');
	expect(pages.items.map((p) => p.id)).toContain(unit.id);

	const detail = await data.detail(project.id, 'pages', unit.id);
	expect(detail.commit).toBe(commit);
	expect(detail.detail.id).toBe(unit.id);
});

test('projectPartsData accepts explicit commit and rejects invalid commit, id, kind, or non-member', async () => {
	const runtime = fixtureRuntime(projectionFixture());
	const data = projectPartsData(runtime, actor);

	expect((await data.overview(project.id, commit)).commit).toBe(commit);
	await expect(data.overview(project.id, 'not-a-commit')).rejects.toMatchObject({
		code: 'invalid-input'
	});
	await expect(data.overview('not-a-uuid')).rejects.toMatchObject({ code: 'invalid-input' });
	await expect(
		data.list(project.id, 'widgets' as unknown as 'pages')
	).rejects.toMatchObject({ code: 'invalid-input' });
	await expect(data.detail(project.id, 'pages', 'no.such.part', commit)).rejects.toMatchObject({
		code: 'not-found'
	});
	await expect(projectPartsData(runtime, outsider).overview(project.id)).rejects.toMatchObject({
		code: 'forbidden'
	});
});
