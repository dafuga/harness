import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { FactoryLessons } from '../src/workflows/factory-optimizer/FactoryLessons';
import { FactoryOptimizationLedger } from '../src/workflows/factory-optimizer/FactoryOptimizationLedger';
import { FactoryOptimizerError } from '../src/workflows/factory-optimizer/FactoryOptimizerError';
import { haikuMax, sonnetMedium, tried } from './support/factory-optimizer/optimizerRecords';

let root = '';
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'factory-optimizer-files-'));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

it('keeps every tried change in the factory ledger, oldest first', async () => {
	const ledger = new FactoryOptimizationLedger(root, 'DoorLock');
	expect(ledger.path).toBe(join(root, 'designs/factories/DoorLock/optimize/ledger.jsonl'));
	await ledger.append(tried(sonnetMedium, 'reverted'));
	await ledger.append(tried(haikuMax, 'kept'));
	expect((await ledger.read()).map((entry) => entry.decision)).toEqual(['reverted', 'kept']);
	expect(() => new FactoryOptimizationLedger(root, 'a/b')).toThrow(FactoryOptimizerError);
});

it('writes lessons to one shared file with a header, one line each', async () => {
	const lessons = new FactoryLessons(root);
	expect(await lessons.read()).toBe('');
	await lessons.append('DoorLock draft: haiku max\n kept, cost -60%.');
	await lessons.append('DoorLock draft: haiku medium reverted, rows failed.');
	const text = await lessons.read();
	expect(lessons.path).toBe(join(root, 'designs/factories/LESSONS.md'));
	expect(text.startsWith('# Factory optimizer lessons')).toBe(true);
	expect(text.match(/^- /gm)).toHaveLength(2);
	expect(text).toContain('- DoorLock draft: haiku max kept, cost -60%.\n');
});
