import { describe, expect, test } from 'vitest';
import {
	referenceRungs,
	rungsFrom
} from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';

const stages = ['desktop', 'tablet', 'phone', 'review'] as const;

describe('the page drawing model ladder', () => {
	test('uses Haiku and Sonnet only', () => {
		expect([...referenceRungs]).toEqual(['haiku', 'sonnet']);
		for (const stage of stages) expect(rungsFrom(undefined, stage)).not.toContain('opus');
		expect(() => rungsFrom('opus', 'desktop')).toThrow('--model takes haiku or sonnet.');
	});

	test('gives every stage a second attempt', () => {
		expect(rungsFrom(undefined, 'desktop')).toEqual(['sonnet', 'sonnet']);
		expect(rungsFrom(undefined, 'review')).toEqual(['sonnet', 'sonnet']);
		expect(rungsFrom(undefined, 'tablet')).toEqual(['haiku', 'sonnet']);
		expect(rungsFrom('sonnet', 'phone')).toEqual(['sonnet', 'sonnet']);
	});
});
