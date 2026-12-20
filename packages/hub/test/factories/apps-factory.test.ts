import { expect, test } from 'vitest';
import {
	AppsFactoryError,
	prepareViewerTarget,
	projectAppsViewer,
	recordLastUsedEnvironment
} from '../../src/lib/factories/AppsFactory';
import type {
	AppsLastUsedStore,
	AppsViewerEnvironmentInput,
	AppsViewerProject
} from '../../src/lib/factories/AppsFactory.types';

const project: AppsViewerProject = {
	id: 'proj-atlas',
	name: 'Atlas',
	authorized: true,
	shownInHub: true,
	allowedHosts: ['dev.atlas.example', 'staging.atlas.example', 'atlas.example']
};

const environments: AppsViewerEnvironmentInput[] = [
	{
		id: 'prod',
		version: '2.1.0',
		revision: 10,
		address: 'https://atlas.example/',
		health: 'healthy',
		live: true
	},
	{
		id: 'dev',
		version: '2.2.0-alpha.1',
		revision: 11,
		address: 'https://dev.atlas.example',
		health: 'healthy',
		live: true
	},
	{
		id: 'stage',
		version: '2.2.0-rc.1',
		revision: 11,
		address: 'https://staging.atlas.example',
		health: 'healthy',
		live: true
	}
];

function expectCode(run: () => unknown, code: string) {
	let caught: unknown;
	try {
		run();
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(AppsFactoryError);
	expect((caught as AppsFactoryError).code).toBe(code);
}

test('orders environments canonically and resolves the chosen target', () => {
	const view = projectAppsViewer({ project, environments, chosenEnvironment: 'production' });
	expect(view.environmentList.map((e) => e.id)).toEqual(['development', 'staging', 'production']);
	expect(view.state).toBe('ready');
	expect(view.canBeOpened).toBe('yes');
	expect(view.addressToShow).toBe('https://atlas.example');
	expect(view.version).toBe('2.1.0');
	expect(view.openInSecureBrowser).toBe(false);
	expect(view.recoveryAction).toBe('none');
	expect(view.lastUsedPreference.save).toBe(true);
});

test('handles asleep environments by offering to start without exposing address', () => {
	const asleepEnvs = environments.map((e) =>
		e.id === 'stage' ? { ...e, health: 'asleep' as const, asleep: true } : e
	);
	const view = projectAppsViewer({
		project,
		environments: asleepEnvs,
		chosenEnvironment: 'stage'
	});
	expect(view.state).toBe('asleep');
	expect(view.canBeOpened).toBe('asleep');
	expect(view.addressToShow).toBeNull();
	expect(view.recoveryAction).toBe('offer-start');
	expect(view.lastUsedPreference.save).toBe(false);
	expectCode(
		() => prepareViewerTarget({ project, environments: asleepEnvs, chosenEnvironment: 'stage' }),
		'ENVIRONMENT_ASLEEP'
	);
});

test('routes apps hidden from Hub to secure browser with comments preserved', () => {
	const hidden = { ...project, shownInHub: false };
	const view = projectAppsViewer({ project: hidden, environments, chosenEnvironment: 'prod' });
	expect(view.state).toBe('secure-browser');
	expect(view.canBeOpened).toBe('yes');
	expect(view.openInSecureBrowser).toBe(true);
	expect(view.commentsPreserved).toBe(true);
	expect(view.recoveryAction).toBe('open-secure-browser');
	expectCode(
		() => prepareViewerTarget({ project: hidden, environments, chosenEnvironment: 'prod' }),
		'APP_NOT_SHOWN_IN_HUB'
	);
});

test('rejects not-live, missing and empty environments with NOT_LIVE', () => {
	const offline = [{ ...environments[0], live: false, health: 'not-live' as const }];
	const view = projectAppsViewer({ project, environments: offline, chosenEnvironment: 'prod' });
	expect(view.state).toBe('not-live');
	expect(view.canBeOpened).toBe('not-live');
	expect(view.addressToShow).toBeNull();
	expectCode(
		() => prepareViewerTarget({ project, environments: offline, chosenEnvironment: 'prod' }),
		'NOT_LIVE'
	);
	expectCode(
		() => projectAppsViewer({ project, environments: [], chosenEnvironment: 'prod' }),
		'NOT_LIVE'
	);
	expectCode(
		() => projectAppsViewer({ project, environments, chosenEnvironment: 'missing' }),
		'NOT_LIVE'
	);
});

test('enforces default-deny project, environment, host and URL authorization', () => {
	expectCode(
		() => projectAppsViewer({ project: null, environments, chosenEnvironment: 'prod' }),
		'UNAUTHORIZED_ACCESS'
	);
	expectCode(
		() =>
			projectAppsViewer({
				project: { ...project, authorized: false },
				environments,
				chosenEnvironment: 'prod'
			}),
		'UNAUTHORIZED_ACCESS'
	);
	expectCode(
		() =>
			projectAppsViewer({
				project: { ...project, allowedEnvironments: ['dev'] },
				environments,
				chosenEnvironment: 'prod'
			}),
		'UNAUTHORIZED_ACCESS'
	);
	expectCode(
		() =>
			projectAppsViewer({
				project,
				environments: [{ ...environments[0], accessGranted: false }],
				chosenEnvironment: 'prod'
			}),
		'UNAUTHORIZED_ACCESS'
	);
	for (const badAddress of [
		'http://atlas.example',
		'javascript:alert(1)',
		'https://user:pass@atlas.example',
		'https://evil.example'
	]) {
		expectCode(
			() =>
				projectAppsViewer({
					project,
					environments: [{ ...environments[0], address: badAddress }],
					chosenEnvironment: 'prod'
				}),
			'UNAUTHORIZED_ACCESS'
		);
	}
});

test('checks revisions before saving last-used environment and supports idempotent retry', () => {
	const initial: AppsLastUsedStore = {};
	const mismatch = recordLastUsedEnvironment(initial, {
		projectId: 'proj-atlas',
		environmentId: 'prod',
		currentRevision: 10,
		expectedRevision: 9,
		authorized: true
	});
	expect(mismatch).toEqual({
		saved: false,
		replayed: false,
		errorCode: 'REVISION_CONFLICT',
		store: initial
	});
	const saved = recordLastUsedEnvironment(initial, {
		projectId: 'proj-atlas',
		environmentId: 'prod',
		currentRevision: 10,
		expectedRevision: 10,
		authorized: true
	});
	expect(saved.saved).toBe(true);
	expect(saved.replayed).toBe(false);
	expect(initial).toEqual({});
	const replayed = recordLastUsedEnvironment(saved.store, {
		projectId: 'proj-atlas',
		environmentId: 'production',
		currentRevision: 10,
		expectedRevision: 9,
		authorized: true
	});
	expect(replayed).toEqual({ saved: true, replayed: true, errorCode: null, store: saved.store });
	const denied = recordLastUsedEnvironment(saved.store, {
		projectId: 'proj-atlas',
		environmentId: 'dev',
		currentRevision: 11,
		expectedRevision: 11,
		authorized: false
	});
	expect(denied.errorCode).toBe('UNAUTHORIZED_ACCESS');
});
