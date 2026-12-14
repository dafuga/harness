/** These states call the unit with title and owner examples and record its boolean result. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { isTrackerPhase4Worker } from '../../src/utils/projects-sessions/isTrackerPhase4Worker';

const recorded = {
	unitId: 'function.projects-sessions-is-tracker-phase4-worker',
	symbol: 'isTrackerPhase4Worker',
	evidence: 'examples-cases'
};

test('Identifies a trailing Phase 4 unit marker', () => {
	const first = isTrackerPhase4Worker('Fix the unit (p4.function.example)', null);
	const second = isTrackerPhase4Worker('Module (P4.service.test)  ', 'Lead');
	expect(first).toBe(true);
	expect(second).toBe(true);
	recordExampleCases(
		{
			...recorded,
			state: 'identifies-a-trailing-phase-4-unit-marker',
			file: 'identifies-a-trailing-phase-4-unit-marker.json'
		},
		[
			{
				name: 'lowercase suffix marker',
				input: { title: 'Fix the unit (p4.function.example)', owner: null },
				output: first
			},
			{
				name: 'uppercase suffix with trailing spaces',
				input: { title: 'Module (P4.service.test)  ', owner: 'Lead' },
				output: second
			}
		]
	);
});

test('Identifies Phase 4 tasks owned by workers', () => {
	const results = [
		isTrackerPhase4Worker('Phase 4 batch', 'Haiku'),
		isTrackerPhase4Worker('phase 4 repair', 'Luna medium'),
		isTrackerPhase4Worker('Phase 4 batch', 'claude-p4-03'),
		isTrackerPhase4Worker('Phase 4 batch', 'Worker A')
	];
	for (const result of results) expect(result).toBe(true);
	recordExampleCases(
		{
			...recorded,
			state: 'identifies-phase-4-tasks-owned-by-workers',
			file: 'identifies-phase-4-tasks-owned-by-workers.json'
		},
		[
			{
				name: 'Haiku owner',
				input: { title: 'Phase 4 batch', owner: 'Haiku' },
				output: results[0]
			},
			{
				name: 'Luna owner',
				input: { title: 'phase 4 repair', owner: 'Luna medium' },
				output: results[1]
			},
			{
				name: 'worker session owner',
				input: { title: 'Phase 4 batch', owner: 'claude-p4-03' },
				output: results[2]
			},
			{
				name: 'named worker owner',
				input: { title: 'Phase 4 batch', owner: 'Worker A' },
				output: results[3]
			}
		]
	);
});

test('Keeps plans and ordinary tasks outside worker groups', () => {
	const results = [
		isTrackerPhase4Worker('Phase 4 plan', 'Coordinator'),
		isTrackerPhase4Worker('Phase 4 plan', null),
		isTrackerPhase4Worker('Plan', 'Haiku'),
		isTrackerPhase4Worker(null, 'worker'),
		isTrackerPhase4Worker('Phase 40 task', 'worker')
	];
	for (const result of results) expect(result).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'keeps-plans-and-ordinary-tasks-outside-worker-groups',
			file: 'keeps-plans-and-ordinary-tasks-outside-worker-groups.json'
		},
		[
			{
				name: 'coordinator plan',
				input: { title: 'Phase 4 plan', owner: 'Coordinator' },
				output: results[0]
			},
			{ name: 'unowned plan', input: { title: 'Phase 4 plan', owner: null }, output: results[1] },
			{
				name: 'ordinary plan with worker owner',
				input: { title: 'Plan', owner: 'Haiku' },
				output: results[2]
			},
			{ name: 'missing title', input: { title: null, owner: 'worker' }, output: results[3] },
			{
				name: 'Phase 40 title',
				input: { title: 'Phase 40 task', owner: 'worker' },
				output: results[4]
			}
		]
	);
});

test('Requires a complete marker at the title end', () => {
	const results = [
		isTrackerPhase4Worker('Fix (p4.)', null),
		isTrackerPhase4Worker('Fix (p4.some unit)', null),
		isTrackerPhase4Worker('Fix (p4.unit) later', null),
		isTrackerPhase4Worker('Fix (other.unit)', null)
	];
	for (const result of results) expect(result).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'requires-a-complete-marker-at-the-title-end',
			file: 'requires-a-complete-marker-at-the-title-end.json'
		},
		[
			{ name: 'empty unit', input: { title: 'Fix (p4.)', owner: null }, output: results[0] },
			{
				name: 'unit containing a space',
				input: { title: 'Fix (p4.some unit)', owner: null },
				output: results[1]
			},
			{
				name: 'marker before title end',
				input: { title: 'Fix (p4.unit) later', owner: null },
				output: results[2]
			},
			{
				name: 'other marker prefix',
				input: { title: 'Fix (other.unit)', owner: null },
				output: results[3]
			}
		]
	);
});
