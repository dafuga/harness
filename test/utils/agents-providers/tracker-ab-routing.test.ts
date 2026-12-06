import { describe, expect, it } from 'vitest';
import { pickTrackerModel } from '../../../src/utils/agents-providers/pickTrackerModel';
import {
	classifyTaskDifficulty,
	pickAbRoute
} from '../../../src/utils/agents-providers/trackerAbRouting';
import { ladderFrom } from '../../../src/utils/agents-providers/parseTrackerModelSpec';
import type { TrackerAbRoutingConfig } from '../../../src/utils/agents-providers/trackerAbRouting.types';

const abRouting: TrackerAbRoutingConfig = {
	enabled: true,
	easyArm: { arm: 'hydrogen-medium', model: 'gemini-4-hydrogen:medium' },
	hardArms: [
		{ arm: 'hydrogen-high', model: 'gemini-4-hydrogen:high' },
		{ arm: 'neon-medium', model: 'gemini-4-neon:medium' }
	]
};

describe('tracker A/B arm routing', () => {
	it('routes easy tasks to the configured easy arm (Hydrogen medium)', () => {
		const ladder = ladderFrom();
		const easyItem = { id: 'e1', title: 'Check: harness PR 1123', kind: 'triage' };
		expect(classifyTaskDifficulty(easyItem)).toBe('easy');
		const picked = pickAbRoute(easyItem, ladder, abRouting, {});
		expect(picked?.arm).toBe('hydrogen-medium');
		expect(picked?.rung.model).toBe('gemini-4-hydrogen');
		expect(picked?.rung.effort).toBe('medium');
		expect(picked?.difficulty).toBe('easy');
	});

	it('alternates hard tasks 50/50 by balancing existing arm counts', () => {
		const ladder = ladderFrom();
		const hardItem = {
			id: 'h1',
			title: 'Refactor distributed scheduler',
			kind: 'feature',
			task_type: 'hard'
		};
		expect(classifyTaskDifficulty(hardItem)).toBe('hard');
		const pick1 = pickAbRoute(hardItem, ladder, abRouting, {
			'hydrogen-high': 14,
			'neon-medium': 2
		});
		expect(pick1?.arm).toBe('neon-medium');
		expect(pick1?.rung.model).toBe('gemini-4-neon');
		expect(pick1?.rung.effort).toBe('medium');
		const pick2 = pickAbRoute(hardItem, ladder, abRouting, {
			'hydrogen-high': 5,
			'neon-medium': 6
		});
		expect(pick2?.arm).toBe('hydrogen-high');
		expect(pick2?.rung.model).toBe('gemini-4-hydrogen');
		expect(pick2?.rung.effort).toBe('high');
	});
});

describe('tracker A/B overrides and pickTrackerModel integration', () => {
	it('honors latest superseding AB tag in item notes when present', () => {
		const ladder = ladderFrom();
		const taggedItem = {
			id: 'h2',
			title: 'Hard feature',
			kind: 'feature',
			brief: 'AB: hydrogen-high\nAB: neon-medium'
		};
		const pick = pickAbRoute(taggedItem, ladder, abRouting, {
			'hydrogen-high': 0,
			'neon-medium': 10
		});
		expect(pick?.arm).toBe('neon-medium');
	});

	it('integrates into pickTrackerModel when config enables abRouting, while explicit --model still wins', () => {
		const hardItem = {
			id: 'h3',
			title: 'Implement new scorecard engine',
			kind: 'feature',
			task_type: 'hard'
		};
		const auto = pickTrackerModel(hardItem, {
			cfg: { autolaunch: { abRouting } },
			abArmCounts: { 'hydrogen-high': 4, 'neon-medium': 1 }
		});
		expect(auto.abArm).toBe('neon-medium');
		expect(auto.rung.model).toBe('gemini-4-neon');
		expect(auto.rung.effort).toBe('medium');
		const pinned = pickTrackerModel(
			{ ...hardItem, model: 'claude-sonnet-5-5:medium' },
			{ cfg: { autolaunch: { abRouting } }, abArmCounts: { 'hydrogen-high': 4, 'neon-medium': 1 } }
		);
		expect(pinned.rung.model).toBe('claude-sonnet-5-5');
	});
});
