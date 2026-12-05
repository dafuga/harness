import { readFileSync } from 'node:fs';
import { test, vi } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { hubRuntime } from '../../src/routes/api/[...path]/hubRuntime';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import type { Env, RuntimeExample } from './hub.function.hub-runtime.test.types';
import { sheets } from '../support/hubHomeFixture';
import { actor, outsider, commit } from '../support/projectionFixture';
import {
	collaborationEnv,
	collaborationGithubFixture
} from '../support/collaborationGithubFixture';

const unitId = 'hub.function.hub-runtime';
const localEnv: Env = { HARNESS_ENVIRONMENT: 'local' };
const collaborationDisabled = {
	code: 'collaboration-disabled',
	message: 'Harness artifact unavailable'
};
const projectUrl = 'https://fixture.example/api/projects/';
const migration = readFileSync(
	new URL('../../db/migrations/0010-hub-collaboration-records.sql', import.meta.url),
	'utf8'
);

function runtimeFor(env: Env): HubApiRuntime {
	return hubRuntime(env);
}

function withEnv(overrides: Env): Env {
	return { ...collaborationEnv, ...overrides };
}

function connectFailure(env: Env): { code: unknown; message: unknown } {
	try {
		runtimeFor(env).connect();
	} catch (error) {
		const failure = error as { code?: unknown; message?: unknown };
		return { code: failure.code, message: failure.message };
	}
	throw new Error('connect() did not fail');
}

function examples(symbol: string, state: string, cases: RuntimeExample[]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: state + '.json' },
		cases
	);
}

test('Builds a runtime with no relay in local mode', () => {
	const runtime = runtimeFor(localEnv);
	const summary = {
		remote: runtime.remote ?? null,
		agent: runtime.agent ?? null,
		hasAuth: runtime.auth !== undefined
	};
	expect(summary).toEqual({ remote: null, agent: null, hasAuth: true });
	examples('hubRuntime', 'builds-a-runtime-with-no-relay-in-local-mode', [
		{ name: 'local environment without relay origin or database', input: localEnv, output: summary }
	]);
});

test('Connects collaboration for a configured repository', async () => {
	const { db, close } = await sheets(migration);
	const env = {
		...collaborationEnv,
		DB: db,
		HARNESS_ENVIRONMENT: 'local',
		HARNESS_PUBLIC_ORIGIN: 'https://fixture.example',
		HARNESS_GOOGLE_CLIENT_ID: 'fixture-google-client',
		HARNESS_SESSION_SECRET: 'synthetic-session-setting-for-local-fixtures',
		HARNESS_GITHUB_APP_ID: '12345',
		HARNESS_GITHUB_PRIVATE_KEY: 'unused-by-provider-fixture',
		HARNESS_GITHUB_CLIENT_ID: 'fixture-github-client',
		HARNESS_GITHUB_CLIENT_SECRET: 'unused-by-provider-fixture'
	} satisfies Env;
	try {
		const summary = await projectCollaboration(env);
		examples('connect', 'connects-collaboration-for-a-configured-repository', [
			{
				name: 'repository settings and disposable private D1',
				input: collaborationEnv,
				output: summary
			}
		]);
	} finally {
		vi.restoreAllMocks();
		await close();
	}
});

async function projectCollaboration(env: Env) {
	const { repository, access, tokens, github } = collaborationGithubFixture();
	const runtime = runtimeFor(env);
	const controller = new HubApiController({
		...runtime,
		auth: { handle: async () => null, actor: async () => actor }
	});
	const empty = await controller.handle(new Request(projectUrl));
	expect(await empty.json()).toEqual([]);
	expect(github).not.toHaveBeenCalled();
	expect(tokens).not.toHaveBeenCalled();
	const connected = runtime.connect();
	const created = await controller.handle(
		new Request(projectUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name: 'Harness', repositoryId: repository.id })
		})
	);
	expect(created.status).toBe(201);
	const project = (await created.json()) as { id: string };
	expect(access).toHaveBeenCalledWith(actor, repository.id);
	await verifyRecords(runtimeFor(env), project.id);
	expect(github).toHaveBeenCalled();
	for (const [input] of tokens.mock.calls) {
		expect(input).toEqual({
			installationId: repository.installationId,
			repositoryIds: [repository.id],
			permissions: { contents: 'read' }
		});
	}
	const summary = {
		hasApi: connected.api !== undefined,
		hasProjection: connected.projection !== undefined
	};
	expect(summary).toEqual({ hasApi: true, hasProjection: true });
	return summary;
}

async function verifyRecords(runtime: HubApiRuntime, projectId: string) {
	const { api } = runtime.connect();
	expect(await api.listProjects(outsider)).toEqual([]);
	await expect(api.listMembers(outsider, projectId)).rejects.toMatchObject({ code: 'forbidden' });
	const viewer = { ...outsider, email: 'reader@example.test', id: 'google:fixture-viewer' };
	const [invite, readOnlyInvite] = await Promise.all([
		api.createInvitation(actor, { projectId, email: outsider.email, role: 'commenter' }),
		api.createInvitation(actor, { projectId, email: viewer.email, role: 'viewer' })
	]);
	await api.acceptInvitation(outsider, { projectId, invitationId: invite.id, code: invite.code });
	await api.acceptInvitation(viewer, {
		projectId,
		invitationId: readOnlyInvite.id,
		code: readOnlyInvite.code
	});
	const entityId = 'harness.project.discussion';
	const thread = await api.addComment(outsider, {
		projectId,
		requestId: '8775318f-d765-4e78-9d40-6cb92e1f6b11',
		anchor: {
			branch: 'main',
			commit,
			entityId,
			version: null,
			imageSha256: null,
			state: null,
			viewport: null,
			region: null
		},
		text: 'Synthetic discussion'
	});
	const reopened = runtime.connect().api;
	expect(await reopened.listMembers(actor, projectId)).toMatchObject([
		{ actorId: actor.id, role: 'owner' },
		{ actorId: outsider.id, role: 'commenter' },
		{ actorId: viewer.id, role: 'viewer' }
	]);
	expect(await reopened.listThreads(actor, { projectId, commit, entityId })).toEqual([thread]);
}

test('Rejects connect when the repository id is invalid', () => {
	const invalidIds: Array<{ name: string; input: Env }> = [
		{ name: 'repository id is empty', input: withEnv({ HARNESS_COLLABORATION_REPOSITORY_ID: '' }) },
		{
			name: 'installation id is zero',
			input: withEnv({ HARNESS_COLLABORATION_INSTALLATION_ID: '0' })
		},
		{
			name: 'repository id is not numeric',
			input: withEnv({ HARNESS_COLLABORATION_REPOSITORY_ID: 'abc' })
		}
	];
	const cases = invalidIds.map(({ name, input }) => ({
		name,
		input,
		error: connectFailure(input)
	}));
	for (const item of cases) {
		expect(item.error).toEqual(collaborationDisabled);
	}
	examples('connect', 'rejects-connect-when-the-repository-id-is-invalid', cases);
});

test('Rejects connect when owner or repo is empty', () => {
	const missingNames: Array<{ name: string; input: Env }> = [
		{ name: 'owner is empty', input: withEnv({ HARNESS_COLLABORATION_OWNER: '' }) },
		{ name: 'repo is empty', input: withEnv({ HARNESS_COLLABORATION_REPO: '' }) }
	];
	const cases = missingNames.map(({ name, input }) => ({
		name,
		input,
		error: connectFailure(input)
	}));
	for (const item of cases) {
		expect(item.error).toEqual(collaborationDisabled);
	}
	examples('connect', 'rejects-connect-when-owner-or-repo-is-empty', cases);
});
