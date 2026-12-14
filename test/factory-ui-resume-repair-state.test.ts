import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FactoryRunStepReceipt } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import {
	RESUME_STATE_FILE,
	loadLimitResumeState,
	saveLimitResumeState
} from '../src/commands/development-tooling/factory-command/factoryRunResume';
import { getPersistentRepairState } from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';

const FLOW_STEPS = [
	'read-approved-plan',
	'prepare-targets',
	'code-part',
	'run-module-unit-tests',
	'test-part-and-eye-review'
] as const;

const dirs: string[] = [];
afterEach(() => {
	while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function makeDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'resume-repair-state-'));
	dirs.push(dir);
	return dir;
}

function stepReceipt(stepId: string, status: 'passed' | 'failed' = 'passed'): FactoryRunStepReceipt {
	return {
		stepId,
		status,
		attempts: 1,
		costUsd: 0,
		outputs: [],
		startedAt: '2026-12-14T00:00:00.000Z',
		finishedAt: '2026-12-14T00:00:01.000Z',
		...(status === 'failed' ? { error: 'eye review failed' } : {})
	};
}

describe('resume-state.json Map/Set round-trip and repairState hydration', () => {
	it('preserves Map and Set fields across saveLimitResumeState -> loadLimitResumeState and supports .clear()', () => {
		const outDir = makeDir();
		const latestKnownFiles = new Map([
			['packages/reports/src/built/components/ScheduledCalendar.svelte', '<div class="cal" />'],
			['packages/reports/src/built/pages/HubScheduledPage.svelte', '<main />']
		]);
		const bestFiles = new Map([
			['packages/reports/src/built/components/ScheduledCalendar.svelte', '<div class="cal-best" />']
		]);
		const seenParts = new Set(['ScheduledCalendar', 'HubScheduledPage']);

		saveLimitResumeState(outDir, {
			name: 'UIBuildFactory',
			flow: 'build-approved-ui-page',
			stoppedAt: 'test-part-and-eye-review',
			failedReceipt: stepReceipt('test-part-and-eye-review', 'failed'),
			priorReceipts: FLOW_STEPS.slice(0, 4).map((id) => stepReceipt(id)),
			bag: {
				planSha256: 'a'.repeat(64),
				planCommit: 'b'.repeat(40),
				_uiCodeRepairState: {
					target: 'Scheduled',
					latestKnownFiles,
					bestFiles,
					bestIssues: ['Glued words on <div.cal-head-row>'],
					nextRejectedSeq: 3
				},
				_extraSet: seenParts
			} as unknown as Record<string, never>
		});

		const loaded = loadLimitResumeState(outDir, 'UIBuildFactory', 'build-approved-ui-page', FLOW_STEPS, {
			planSha256: 'a'.repeat(64),
			planCommit: 'b'.repeat(40)
		});

		expect(loaded.bag._extraSet).toBeInstanceOf(Set);
		expect([...(loaded.bag._extraSet as unknown as Set<string>)]).toEqual([
			'ScheduledCalendar',
			'HubScheduledPage'
		]);

		const repairState = getPersistentRepairState(loaded.bag as Record<string, unknown>, 'Scheduled');
		expect(repairState.latestKnownFiles).toBeInstanceOf(Map);
		expect(repairState.latestKnownFiles.get('packages/reports/src/built/components/ScheduledCalendar.svelte')).toBe(
			'<div class="cal" />'
		);
		expect(repairState.bestFiles).toBeInstanceOf(Map);
		expect(repairState.bestFiles?.get('packages/reports/src/built/components/ScheduledCalendar.svelte')).toBe(
			'<div class="cal-best" />'
		);
		expect(repairState.bestIssues).toEqual(['Glued words on <div.cal-head-row>']);
		expect(repairState.nextRejectedSeq).toBe(3);

		// Must not throw "repairState.latestKnownFiles.clear is not a function" on visual repair resume.
		expect(() => repairState.latestKnownFiles.clear()).not.toThrow();
		expect(repairState.latestKnownFiles.size).toBe(0);
	});

	it('hydrates legacy resume-state.json where Map serialized as plain {} into a real Map', () => {
		const outDir = makeDir();
		saveLimitResumeState(outDir, {
			name: 'UIBuildFactory',
			flow: 'build-approved-ui-page',
			stoppedAt: 'test-part-and-eye-review',
			failedReceipt: stepReceipt('test-part-and-eye-review', 'failed'),
			priorReceipts: FLOW_STEPS.slice(0, 4).map((id) => stepReceipt(id)),
			bag: {
				planSha256: 'a'.repeat(64),
				planCommit: 'b'.repeat(40)
			}
		});
		const file = join(outDir, RESUME_STATE_FILE);
		const raw = JSON.parse(readFileSync(file, 'utf8')) as { bag: Record<string, unknown> };
		raw.bag._uiCodeRepairState = {
			target: 'Scheduled',
			latestKnownFiles: {},
			bestFiles: {},
			bestIssues: ['issue-1'],
			nextRejectedSeq: 2
		};
		writeFileSync(file, JSON.stringify(raw, null, '\t'));

		const loaded = loadLimitResumeState(outDir, 'UIBuildFactory', 'build-approved-ui-page', FLOW_STEPS, {
			planSha256: 'a'.repeat(64),
			planCommit: 'b'.repeat(40)
		});
		const repairState = getPersistentRepairState(loaded.bag as Record<string, unknown>, 'Scheduled');
		expect(repairState.latestKnownFiles).toBeInstanceOf(Map);
		expect(() => repairState.latestKnownFiles.clear()).not.toThrow();
		expect(repairState.bestFiles).toBeUndefined();
		expect(repairState.nextRejectedSeq).toBe(2);
	});
});
