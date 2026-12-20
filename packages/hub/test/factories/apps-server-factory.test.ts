import { expect, test } from 'vitest';
import {
	authorizeScopedProject,
	deployedHubProject,
	checkEachEnvironment,
	listProjectEnvironments,
	prepareReleaseIntent,
	recordReleaseOutcome
} from '../../src/lib/factories/AppsServerFactory';
import type { AppsProjectRecord } from '../../src/lib/factories/AppsServerFactory.types';

const baseProject: AppsProjectRecord = {
	id: 'proj-atlas',
	name: 'Atlas',
	ownerId: 'owner-1',
	memberIds: ['member-1'],
	allowedHosts: ['dev.atlas.example', 'staging.atlas.example', 'atlas.example'],
	shownInHub: true,
	revision: 'rev-3',
	environments: [
		{ environment: 'prod', address: 'https://atlas.example', version: '1.2.0', health: 'healthy' },
		{
			environment: 'dev',
			address: 'https://dev.atlas.example',
			version: '1.3.0',
			health: 'healthy'
		},
		{
			environment: 'staging',
			address: 'https://staging.atlas.example',
			version: '1.3.0',
			health: 'asleep',
			asleep: true
		}
	]
};

test('masks non-members as PROJECT_NOT_FOUND and orders environments', () => {
	expect(authorizeScopedProject(baseProject, 'outsider')).toMatchObject({
		ok: false,
		code: 'PROJECT_NOT_FOUND'
	});
	expect(listProjectEnvironments(baseProject, null)).toMatchObject({
		ok: false,
		code: 'PROJECT_NOT_FOUND'
	});
	const listed = listProjectEnvironments(baseProject, 'member-1');
	expect(listed.ok).toBe(true);
	if (!listed.ok) return;
	expect(listed.data.environmentsInOrder.map((e) => e.environment)).toEqual([
		'development',
		'staging',
		'production'
	]);
	expect(listed.data.byEnvironment.production).toEqual({
		address: 'https://atlas.example',
		version: '1.2.0',
		health: 'healthy'
	});
});

test('checks environment health and rejects conflicting duplicates', () => {
	const healthy = checkEachEnvironment([
		{ environment: 'prod', address: 'https://atlas.example', version: '1.2.0', health: 'healthy' }
	]);
	expect(healthy).toMatchObject({
		ok: true,
		data: { allHealthy: true, status: 'healthy', checkedCount: 1 }
	});
	const conflict = checkEachEnvironment([
		{ environment: 'prod', address: 'https://atlas.example', version: '1.2.0', health: 'healthy' },
		{
			environment: 'production',
			address: 'https://atlas.example',
			version: '1.3.0',
			health: 'healthy'
		}
	]);
	expect(conflict).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
});

test('requires explicit production approval and never performs live actions', () => {
	const refused = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3'
	});
	expect(refused).toMatchObject({ ok: false, code: 'PRODUCTION_APPROVAL_REQUIRED' });
	const wrongVersion = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3',
		approval: { approved: true, approvedBy: 'daniel', environment: 'production', version: '1.2.9' }
	});
	expect(wrongVersion).toMatchObject({ ok: false, code: 'PRODUCTION_APPROVAL_REQUIRED' });
	const approved = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3',
		approval: { approved: true, approvedBy: 'daniel', environment: 'production', version: '1.3.0' }
	});
	expect(approved.ok).toBe(true);
	if (!approved.ok) return;
	expect(approved.data).toMatchObject({
		approvedBy: 'daniel',
		typedIntentOnly: true,
		liveCall: false,
		executedProductionAction: false
	});
});

test('handles revision conflicts and idempotent key reuse', () => {
	const stale = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'start',
		environment: 'staging',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-2'
	});
	expect(stale).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
	const intentRes = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3',
		approval: { approved: true, approvedBy: 'daniel', environment: 'production', version: '1.3.0' },
		idempotencyKey: 'rel-key-001'
	});
	expect(intentRes.ok).toBe(true);
	if (!intentRes.ok) return;
	const conflict = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-2',
		idempotencyKey: 'rel-key-001',
		existingIntents: { 'rel-key-001': intentRes.data }
	});
	expect(conflict).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
});

test('records refusal and rollback when new version fails to start', () => {
	const intentRes = prepareReleaseIntent({
		project: baseProject,
		actorId: 'owner-1',
		action: 'release',
		environment: 'production',
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3',
		approval: { approved: true, approvedBy: 'daniel', environment: 'production', version: '1.3.0' },
		idempotencyKey: 'rel-key-002'
	});
	expect(intentRes.ok).toBe(true);
	if (!intentRes.ok) return;
	const refused = recordReleaseOutcome({
		intent: intentRes.data,
		refused: true,
		refusedBy: 'daniel'
	});
	expect(refused).toMatchObject({
		ok: true,
		data: { outcome: 'refused', decidedBy: 'daniel', liveVersion: '1.2.0' }
	});
	const rollback = recordReleaseOutcome({ intent: intentRes.data, newVersionStarts: false });
	expect(rollback.ok).toBe(false);
	if (rollback.ok) return;
	expect(rollback.code).toBe('NEW_VERSION_DOES_NOT_START');
	expect(rollback.outcome).toMatchObject({
		outcome: 'rolled-back',
		rolledBack: true,
		restoredVersion: '1.2.0',
		liveVersion: '1.2.0',
		liveCall: false,
		executedProductionAction: false
	});
});

test('the deployed Harness preview lists only the configured HTTPS origin for its owner', () => {
	const deployment = {
		HARNESS_PUBLIC_ORIGIN: 'https://preview.example',
		HARNESS_ENVIRONMENT: 'staging' as const
	};
	const project = deployedHubProject('harness', 'owner-1', deployment, 'r123');
	expect(listProjectEnvironments(project, 'someone-else').ok).toBe(false);
	expect(listProjectEnvironments(project, 'owner-1')).toMatchObject({
		ok: true,
		data: {
			revision: 'r123',
			environmentsInOrder: [
				{ address: 'https://preview.example', version: 'r123', environment: 'staging' }
			]
		}
	});
	expect(deployedHubProject('other', 'owner-1', deployment, 'r123')).toBeNull();
	expect(
		deployedHubProject(
			'harness',
			'owner-1',
			{ ...deployment, HARNESS_PUBLIC_ORIGIN: 'https://user@other.example/hidden' },
			'r123'
		)
	).toBeNull();
	expect(deployedHubProject('harness', '', deployment, 'r123')).toBeNull();
});
