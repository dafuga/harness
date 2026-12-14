import { expect, test } from 'vitest';
import { projectsData } from '../../src/lib/projects-sessions/projectsData';
import { hubRuntime } from '../../src/routes/api/[...path]/hubRuntime';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { actor, outsider, project, projectionFixture } from '../support/projectionFixture';

function fixtureRuntime(f: ReturnType<typeof projectionFixture>): HubApiRuntime {
	return {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => ({ api: f.api, projection: f.projection })
	};
}

test('projectsData.list returns projects and preserves owner collaboration-disabled fallback', async () => {
	const runtime = fixtureRuntime(projectionFixture());
	const list = await projectsData(runtime, actor).list();
	expect(list).toHaveLength(1);
	expect(list[0].id).toBe(project.id);

	const unconfigured = hubRuntime({
		HARNESS_ENVIRONMENT: 'local',
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id
	});
	expect(await projectsData(unconfigured, actor).list()).toEqual([]);
	await expect(projectsData(unconfigured, outsider).list()).rejects.toMatchObject({
		code: 'collaboration-disabled'
	});
});

test('projectsData.read validates UUID and computes executionAvailable', async () => {
	const runtime = fixtureRuntime(projectionFixture());
	const detail = await projectsData(runtime, actor).read(project.id);
	expect(detail.id).toBe(project.id);
	expect(detail.executionAvailable).toBe(false);

	await expect(projectsData(runtime, actor).read('not-a-uuid')).rejects.toMatchObject({
		code: 'invalid-input'
	});
	await expect(projectsData(runtime, outsider).read(project.id)).rejects.toMatchObject({
		code: 'forbidden'
	});
});

test('projectsData.create forwards name and repositoryId to collaboration API', async () => {
	const runtime = fixtureRuntime(projectionFixture());
	const created = await projectsData(runtime, actor).create({
		name: 'New Project',
		repositoryId: project.sourceRepository.id
	});
	expect(created.name).toBe('New Project');
});
