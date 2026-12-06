import { describe, expect, test } from 'vitest';
import {
	referenceRungs,
	rungsFrom
} from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';

const stages = ['desktop', 'tablet', 'phone', 'review'] as const;

describe('the page drawing model ladder', () => {
	test('stays on Haiku by default for all stages, never Opus or Sonnet escalation', () => {
		expect([...referenceRungs]).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		for (const stage of stages) expect(rungsFrom(undefined, stage)).not.toContain('opus');
		for (const stage of stages) expect(rungsFrom(undefined, stage)).not.toContain('sonnet');
		expect(() => rungsFrom('opus', 'desktop')).toThrow(
			'--model takes haiku, antigravity-claude-sonnet-5-5, or sonnet.'
		);
	});

	test('retries on Haiku (max 2 retries) without escalating to Antigravity Sonnet', () => {
		expect(rungsFrom(undefined, 'desktop')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'tablet')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'phone')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'review')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom('haiku', 'desktop')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom('antigravity-claude-sonnet-5-5', 'phone')).toEqual([
			'antigravity-claude-sonnet-5-5',
			'antigravity-claude-sonnet-5-5'
		]);
		expect(rungsFrom('sonnet', 'phone')).toEqual(['sonnet', 'sonnet']);
	});
});
