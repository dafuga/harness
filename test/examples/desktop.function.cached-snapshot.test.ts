import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cachedSnapshot } from '../../packages/desktop/src/lib/verification-evidence/select-environment/capacitor-bridge-adapter/cachedSnapshot';
import type { ProjectSnapshot } from '../../packages/desktop/src/models/development-tooling/Desktop.types';

const offlineState = 'marks-a-saved-copy-offline-and-read-only';
const identityState = 'uses-the-snapshot-revision-and-saved-owner-identity';
const replacementState = 'replaces-stale-cache-metadata-while-keeping-project-contents';

function snapshot(projectId?: string): ProjectSnapshot {
	return {
		project: {
			name: 'Harbor Lights',
			root: '/workspace/project',
			...(projectId ? { id: projectId } : {}),
			kind: 'local'
		},
		revision: { branch: 'main', commit: 'commit-42', tip: 'commit-42', atTip: true },
		branches: [{ name: 'main', tip: 'commit-42', current: true }],
		commits: [
			{ hash: 'commit-42', subject: 'Add chart legend', authoredAt: '2026-11-13T09:12:44Z' }
		],
		entities: [],
		writable: true
	};
}

test('Marks a saved copy offline and read-only', () => {
	const input = snapshot('project-42');
	const saved = { cachedAt: '2026-11-14T18:42:07.512Z', principal: 'phone-7' };
	const output = cachedSnapshot(input, saved);
	expect(output).toMatchObject({
		writable: false,
		cache: { readOnly: true, status: 'offline', cachedAt: saved.cachedAt }
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.cached-snapshot',
			symbol: 'cachedSnapshot',
			state: offlineState,
			evidence: 'examples-cases',
			file: `${offlineState}.json`
		},
		[{ name: 'saved phone copy', input: { snapshot: input, saved }, output }]
	);
});

test('Uses the snapshot revision and saved owner identity', () => {
	const input = snapshot();
	const saved = { cachedAt: '2026-11-14T18:42:07.512Z', principal: 'fictional-phone-owner' };
	const output = cachedSnapshot(input, saved);
	expect(output.cache?.identity).toMatchObject({
		principalId: saved.principal,
		projectId: '',
		requestedRef: 'main',
		sourceCommit: 'commit-42'
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.cached-snapshot',
			symbol: 'cachedSnapshot',
			state: identityState,
			evidence: 'examples-cases',
			file: `${identityState}.json`
		},
		[
			{
				name: 'revision and saved phone owner identify the copy',
				input: { snapshot: input, saved },
				output
			}
		]
	);
});

test('Replaces stale cache metadata while keeping project contents', () => {
	const input: ProjectSnapshot = {
		...snapshot('project-42'),
		capabilities: {
			comments: true,
			agents: false,
			planning: true,
			approval: false,
			source: 'local'
		},
		cache: {
			cachedAt: '2026-11-01T00:00:00Z',
			readOnly: false,
			status: 'fresh',
			publication: 'remote',
			identity: {
				principalId: 'old-owner',
				projectId: 'old-project',
				repositoryId: 9,
				requestedRef: 'old',
				sourceCommit: 'old',
				sourceTree: 'old-tree',
				notesRef: null,
				notesRevision: null,
				evidenceRef: null,
				evidenceRevision: null,
				historyIndexRevision: null,
				artifactHash: null,
				profile: null
			}
		},
		entities: [
			{
				id: 'entity-1',
				category: 'components',
				kind: 'component',
				title: 'Legend',
				summary: 'Chart legend',
				changed: false,
				planned: false,
				hasPlan: false,
				lifecycle: null,
				verification: 'unknown',
				verificationNote: '',
				latestVersion: null,
				approvedVersion: null,
				threadCount: 0,
				thumbnail: null
			}
		]
	};
	const before = JSON.stringify(input);
	const saved = { cachedAt: '2026-11-14T18:42:07.512Z', principal: 'phone-7' };
	const output = cachedSnapshot(input, saved);
	expect(output.cache).toMatchObject({ status: 'offline', readOnly: true, publication: 'unknown' });
	expect(output.revision).toEqual(input.revision);
	expect(output.entities).toEqual(input.entities);
	expect(JSON.stringify(input)).toBe(before);
	recordExampleCases(
		{
			unitId: 'desktop.function.cached-snapshot',
			symbol: 'cachedSnapshot',
			state: replacementState,
			evidence: 'examples-cases',
			file: `${replacementState}.json`
		},
		[
			{
				name: 'stale cache is replaced and contents stay intact',
				input: { snapshot: input, saved },
				output
			}
		]
	);
});
