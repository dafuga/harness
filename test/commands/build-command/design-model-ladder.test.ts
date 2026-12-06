import { describe, expect, test } from 'vitest';
import {
	referenceRungs,
	rungsFrom
} from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';

const stages = ['desktop', 'tablet', 'phone', 'review'] as const;

describe('the page drawing model ladder', () => {
	test('always uses Haiku max and rejects non-Haiku or lower-effort models', () => {
		expect([...referenceRungs]).toEqual(['haiku']);
		for (const stage of stages)
			expect(rungsFrom(undefined, stage)).toEqual(['haiku', 'haiku', 'haiku']);
		expect(() => rungsFrom('opus', 'desktop')).toThrow(
			'--model must be haiku or claude-haiku-5-5:max.'
		);
		expect(() => rungsFrom('sonnet', 'phone')).toThrow(
			'--model must be haiku or claude-haiku-5-5:max.'
		);
		expect(() => rungsFrom('antigravity-claude-sonnet-5-5', 'phone')).toThrow(
			'--model must be haiku or claude-haiku-5-5:max.'
		);
		expect(() => rungsFrom('haiku:medium', 'desktop')).toThrow(
			'--model must be haiku or claude-haiku-5-5:max.'
		);
	});

	test('draws and self-checks on Haiku max and retries on Haiku max (max 2 retries) without escalating', () => {
		expect(rungsFrom(undefined, 'desktop')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'tablet')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'phone')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom(undefined, 'review')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom('haiku', 'desktop')).toEqual(['haiku', 'haiku', 'haiku']);
		expect(rungsFrom('claude-haiku-5-5:max', 'review')).toEqual(['haiku', 'haiku', 'haiku']);
	});
});
