import { listedComparison } from '../../src/lib/projects-sessions/hub-home/CompareFactory.last';
import { describe, expect, it } from 'vitest';
import {
	buildPickerOptions,
	chooseDefaultLeftKey,
	CompareFactoryError,
	computeCommentProgress,
	parseCompareKey,
	prepareComparison,
	readLastComparison,
	recordLastComparison
} from '../../src/lib/projects-sessions/hub-home/CompareFactory';
import type {
	CompareBuildInput,
	CompareEnvironmentInput,
	ComparePrototypeVersionInput
} from '../../src/lib/projects-sessions/hub-home/CompareFactory.types';

const ENVS: readonly CompareEnvironmentInput[] = [
	{
		id: 'staging',
		name: 'Staging',
		version: '2.15.1',
		health: 'healthy',
		live: true,
		pages: [{ name: 'Home' }, { name: 'Settings' }, { name: 'Timeline', isTimeline: true }]
	},
	{
		id: 'production',
		name: 'Production',
		version: '2.15.0',
		health: 'healthy',
		live: true,
		pages: [{ name: 'Settings' }, { name: 'Home' }]
	},
	{ id: 'preview', name: 'Preview', version: '2.16.0', soon: true, live: false }
];

const mkBuild = (
	version: string,
	openable = true,
	nearestOpenableVersion?: string
): CompareBuildInput => ({
	version,
	commit: '9f3c2ab',
	builtAt: 'today',
	note: 'Build',
	openable,
	environments: [],
	...(nearestOpenableVersion ? { nearestOpenableVersion, unavailableReason: 'Stopped.' } : {})
});
const BUILDS: readonly CompareBuildInput[] = [
	{ ...mkBuild('2.15.1'), environments: ['Staging'] },
	mkBuild('2.14.2'),
	mkBuild('2.14.0', false, '2.14.2')
];
const REV_20 = 'a'.repeat(64);
const REV_19 = 'b'.repeat(64);
const mkProto = (ver: string, rev: string, latest: boolean, pages: string[]) => ({
	planId: 'p1',
	planTitle: 'Hub',
	version: ver,
	revision: rev,
	latest,
	pages: pages.map((name) => ({ name, ...(name === 'Timeline' ? { isTimeline: true } : {}) }))
});
const PROTOS: readonly ComparePrototypeVersionInput[] = [
	mkProto('20', REV_20, true, ['Home', 'Plans', 'Timeline']),
	mkProto('19', REV_19, false, ['Home'])
];

describe('CompareFactory keys and matching', () => {
	it('parses valid CompareKeys and chooses cvFirst defaults', () => {
		expect(parseCompareKey('e:staging')).toEqual({ kind: 'environment', envId: 'staging' });
		expect(parseCompareKey('b:2.15.0')).toEqual({ kind: 'build', version: '2.15.0' });
		expect(parseCompareKey('p:p1:20')).toEqual({ kind: 'prototype', planId: 'p1', version: '20' });
		expect(parseCompareKey('bad:key')).toBeNull();
		expect(chooseDefaultLeftKey('p:p1:20', ENVS, BUILDS, PROTOS)).toBe(`p:p1:${REV_19}`);
		expect(chooseDefaultLeftKey(`p:p1:${REV_20}`, ENVS, BUILDS, PROTOS)).toBe(`p:p1:${REV_19}`);
		expect(buildPickerOptions(ENVS, BUILDS, PROTOS).prototypeVersions[0]).toMatchObject({
			revision: REV_20,
			key: `p:p1:${REV_20}`
		});
		expect(chooseDefaultLeftKey('e:staging', ENVS, BUILDS, PROTOS)).toBe('e:production');
		expect(chooseDefaultLeftKey('e:staging', [ENVS[0]], BUILDS, PROTOS)).toBe('b:2.14.2');
	});

	it('matches synced pages and reports missing or timeline pages', () => {
		const base = { projectId: 'p', authorized: true, currentPageIndex: 0, sync: true };
		const ok = prepareComparison({
			...base,
			rightKey: 'e:staging',
			leftKey: 'e:production',
			environments: ENVS
		});
		expect(ok.leftPageIndex).toBe(1);
		expect(ok.availableLeftPages).toEqual([
			{ name: 'Settings', index: 0 },
			{ name: 'Home', index: 1 }
		]);
		const miss = prepareComparison({
			...base,
			rightKey: 'p:p1:20',
			leftKey: 'p:p1:19',
			currentPageIndex: 1,
			prototypeVersions: PROTOS
		});
		expect(miss).toMatchObject({ leftPageIndex: -1, missingPageTitle: 'Plans' });
		const tl = prepareComparison({
			...base,
			rightKey: 'p:p1:20',
			leftKey: 'p:p1:19',
			currentPageIndex: 2,
			prototypeVersions: PROTOS
		});
		expect(tl.timelineSingleSideOnly).toBe(true);
	});
});

describe('CompareFactory unsynced and fallbacks', () => {
	it('clamps left page and keeps device override when unsynced', () => {
		const res = prepareComparison({
			projectId: 'p',
			authorized: true,
			rightKey: 'e:staging',
			leftKey: 'e:production',
			currentPageIndex: 0,
			sync: false,
			leftPageOverride: 99,
			leftDeviceOverride: 'phone',
			environments: ENVS
		});
		expect(res).toMatchObject({ leftPageIndex: 1, leftDeviceOverride: 'phone' });
	});
});

describe('CompareFactory fallbacks and progress', () => {
	it('flags sameVersion, fresh builds and unavailable fallbacks', () => {
		const same = prepareComparison({
			projectId: 'p',
			authorized: true,
			rightKey: 'e:staging',
			leftKey: 'e:staging',
			currentPageIndex: 0,
			sync: true,
			environments: ENVS,
			comments: [{ id: 'c1', status: 'done', comparedWith: 'Prod', finalVersion: '2.15.1' }]
		});
		expect(same.sameVersion).toBe(true);
		expect(same.right.isFresh).toBe(true);
		const old = prepareComparison({
			projectId: 'p',
			authorized: true,
			rightKey: 'e:staging',
			leftKey: 'b:2.14.0',
			currentPageIndex: 0,
			sync: true,
			environments: ENVS,
			builds: BUILDS
		});
		expect(old.left).toMatchObject({ available: false, fallbackKey: 'b:2.14.2' });
		expect(buildPickerOptions(ENVS, BUILDS, PROTOS).builds[2].nearestKey).toBe('b:2.14.2');
	});

	it('refuses unauthorized calls and guards per-device storage revisions', () => {
		const unauth = { projectId: 'p', authorized: false, rightKey: 'e:staging' as const };
		expect(() => prepareComparison({ ...unauth, currentPageIndex: 0, sync: true })).toThrow(
			CompareFactoryError
		);
		const req = {
			authorized: true,
			projectId: 'p',
			subjectId: 'app',
			leftKey: 'b:2.14.2' as const,
			expectedRevision: 'r1',
			currentRevision: 'r1'
		};
		const saved = recordLastComparison({}, req);
		expect(recordLastComparison(saved.store, req).replayed).toBe(true);
		expect(recordLastComparison(saved.store, { ...req, currentRevision: 'r2' }).errorCode).toBe(
			'REVISION_CONFLICT'
		);
		expect(readLastComparison(saved.store, 'p', 'app')).toBe('b:2.14.2');
		const sources = { environments: ENVS, builds: BUILDS, prototypeVersions: [] };
		expect(listedComparison('b:2.14.2', sources)).toBe('b:2.14.2');
		expect(listedComparison('e:production', sources)).toBe('e:production');
		expect(listedComparison('e:removed', sources)).toBeNull();
		expect(listedComparison('p:other:2', sources)).toBeNull();
	});
});

describe('CompareFactory comment progress', () => {
	it('projects 4-step comment progress matching prototype cvSteps', () => {
		const work = computeCommentProgress(
			{ id: 'c1', status: 'work', comparedWith: 'Prod', version: '2.15.0' },
			'app',
			'e:production'
		);
		expect(work?.steps[1]).toEqual({ label: 'Session is working', state: 'now', spinning: true });
		const ok = computeCommentProgress(
			{
				id: 'c2',
				status: 'answered',
				comparedWith: 'Prod',
				readyVersion: '2.15.2',
				waitingForOk: true
			},
			'app',
			'e:production'
		);
		expect(ok?.steps[3]).toEqual({ label: 'Waits for your OK', state: 'now', spinning: false });
		const done = computeCommentProgress(
			{ id: 'c3', status: 'done', comparedWith: 'Prod', version: '2.15.0' },
			'app',
			'e:production'
		);
		expect(done?.compareBeforeKey).toBe('b:2.15.0');
	});
});
