import { expect, test } from 'vitest';
import { z } from 'zod';
import {
	decodeMuseReply,
	isMuseModel,
	MUSE_ENV,
	museExecArgs
} from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';

test('factoryCommandModel accepts muse-ember-1.1 with optional effort and keeps META_API_KEY unset', () => {
	expect(isMuseModel('muse-ember-1.1')).toBe(true);
	expect(isMuseModel('gemini-4-hydrogen')).toBe(false);
	expect(factoryCommandModel({ model: 'muse-ember-1.1' })).toBe('muse-ember-1.1:medium');
	expect(factoryCommandModel({ model: 'muse-ember-1.1:high' })).toBe('muse-ember-1.1:high');
	expect(() => factoryCommandModel({ model: 'unknown-model' })).toThrow(/Muse Code/);
	expect(Object.hasOwn(MUSE_ENV, 'META_API_KEY')).toBe(true);
	expect(MUSE_ENV.META_API_KEY).toBeUndefined();
	expect(museExecArgs('muse-ember-1.1', 'medium', '/tmp/p.txt')).toEqual([
		'exec',
		'--model',
		'muse-ember-1.1',
		'--preset',
		'empty',
		'--reasoning-effort',
		'medium',
		'--prompt-file',
		'/tmp/p.txt'
	]);
});

test('decodeMuseReply parses fenced JSON and coerces top-level schema keys', () => {
	const schema = z.object({ 'plan-sections output': z.string() });
	const req = {
		stepId: 'plan-sections',
		model: 'muse-ember-1.1',
		effort: 'medium',
		prompt: '',
		schema,
		maxBudgetUsd: 0
	};
	const reply = '```json\n{"sections":["topbar","main"]}\n```';
	expect(decodeMuseReply(req, reply)).toEqual({
		'plan-sections output': '{"sections":["topbar","main"]}'
	});
});
