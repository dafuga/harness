import { describe, expect, test } from 'vitest';
import {
	referenceRungs,
	rungsFrom
} from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';

const stages = ['desktop', 'tablet', 'phone', 'review'] as const;

describe('the page drawing model ladder', () => {
	test('uses Haiku and Antigravity Sonnet by default, never Opus', () => {
		expect([...referenceRungs]).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		for (const stage of stages) expect(rungsFrom(undefined, stage)).not.toContain('opus');
		for (const stage of stages) expect(rungsFrom(undefined, stage)).not.toContain('sonnet');
		expect(() => rungsFrom('opus', 'desktop')).toThrow(
			'--model takes haiku, antigravity-claude-sonnet-5-5, or sonnet.'
		);
	});

	test('draws with Haiku first and escalates to Antigravity Sonnet on failure', () => {
		expect(rungsFrom(undefined, 'desktop')).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		expect(rungsFrom(undefined, 'tablet')).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		expect(rungsFrom(undefined, 'phone')).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		expect(rungsFrom(undefined, 'review')).toEqual([
			'antigravity-claude-sonnet-5-5',
			'antigravity-claude-sonnet-5-5'
		]);
		expect(rungsFrom('haiku', 'desktop')).toEqual(['haiku', 'antigravity-claude-sonnet-5-5']);
		expect(rungsFrom('antigravity-claude-sonnet-5-5', 'phone')).toEqual([
			'antigravity-claude-sonnet-5-5',
			'antigravity-claude-sonnet-5-5'
		]);
		expect(rungsFrom('sonnet', 'phone')).toEqual(['sonnet', 'sonnet']);
	});
});
