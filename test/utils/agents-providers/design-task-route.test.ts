import { describe, expect, test } from 'vitest';
import { classifyDesignTier } from '../../../src/utils/agents-providers/designTaskRoute';
import { fixedTaskRoute } from '../../../src/utils/agents-providers/fixedTaskRoute';
import { ladderFrom } from '../../../src/utils/agents-providers/parseTrackerModelSpec';

const ladder = ladderFrom();

describe('design task routing rubric (vvfexn)', () => {
	test('routes pattern-reuse variants to Sonnet medium with Opus high retry', () => {
		const item = { title: 'Design: phone size and extra states for weather card' };
		expect(classifyDesignTier(item)).toBe('variant');
		const route = fixedTaskRoute(item, ladder, 'design');
		expect(route?.steps.map(({ model, effort }) => [model, effort])).toEqual([
			['claude-sonnet-5-5', 'medium'],
			['claude-opus-5-5', 'high']
		]);
		expect(route?.why).toBe('design (variant): Sonnet medium');
	});

	test('routes new pages from existing parts to Opus high with Fable high retry', () => {
		const item = {
			title: 'Design: subtasks view',
			notes: 'New page built from existing design-system parts with a written spec.'
		};
		expect(classifyDesignTier(item)).toBe('page');
		const route = fixedTaskRoute(item, ladder, 'design');
		expect(route?.steps.map(({ model, effort }) => [model, effort])).toEqual([
			['claude-opus-5-5', 'high'],
			['claude-fable-5-2', 'high']
		]);
		expect(route?.why).toBe('design (page): Opus high');
	});

	test('routes novel visual design and options to Fable high', () => {
		const item = { title: 'Design: new Home dashboard concept — give Daniel options' };
		expect(classifyDesignTier(item)).toBe('core');
		const route = fixedTaskRoute(item, ladder, 'design');
		expect(route?.steps.map(({ model, effort }) => [model, effort])).toEqual([
			['claude-fable-5-2', 'high']
		]);
		expect(route?.why).toBe('design: Fable high');
	});

	test('respects explicit design-tier tags over heuristics', () => {
		expect(
			classifyDesignTier({
				title: 'Design: new Home dashboard',
				notes: 'design-tier: variant'
			})
		).toBe('variant');
		expect(
			classifyDesignTier({
				title: 'Design: sibling card',
				notes: 'design-tier: opus'
			})
		).toBe('page');
		expect(
			classifyDesignTier({
				title: 'Design: lists page',
				notes: 'design-tier: fable'
			})
		).toBe('core');
	});

	test('defaults empty or ambiguous design items to Fable high', () => {
		const route = fixedTaskRoute({}, ladder, 'design');
		expect(route?.steps.map(({ model, effort }) => [model, effort])).toEqual([
			['claude-fable-5-2', 'high']
		]);
		expect(route?.why).toBe('design: Fable high');
	});
});
