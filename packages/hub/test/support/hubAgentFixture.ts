import { vi } from 'vitest';
import type { ProjectSummary } from 'collaboration';
import { HubAgentController, type HubAgentPort } from '../../src/controllers/HubAgentController';
import { outsider, project, commit, projectionFixture } from '../support/projectionFixture';

export const origin = 'https://fixture.example';
export const start = {
	method: 'startRun',
	requestId: '8775318f-d765-4e78-9d40-6cb92e1f6b11',
	revision: { branch: 'feat/a/b', commit },
	input: {
		intent: 'task',
		mode: 'ask',
		category: 'functions',
		projectId: project.id,
		provider: 'codex',
		model: 'fixture-model',
		effort: null,
		text: 'Inspect the project',
		branch: 'feat/a/b',
		commit
	}
};
export function fixture(role: ProjectSummary['role'] = 'writer') {
	const f = projectionFixture();
	f.records.members.push({
		projectId: project.id,
		actorId: outsider.id,
		name: outsider.name,
		email: outsider.email,
		role
	});
	const execute = vi.fn<HubAgentPort['execute']>().mockResolvedValue({ runId: 'run' });
	const executor = {
		available: vi.fn().mockResolvedValue(true),
		revoke: vi.fn().mockResolvedValue(undefined),
		execute
	};
	const handle = (body: unknown = start, port: HubAgentPort | undefined = executor) =>
		new HubAgentController({
			api: f.api,
			projection: f.projection,
			actor: outsider,
			projectId: project.id,
			executor: port,
			request: new Request(`${origin}/api/projects/${project.id}/agent`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin },
				body: JSON.stringify(body)
			})
		}).handle();
	return { ...f, executor, handle };
}
