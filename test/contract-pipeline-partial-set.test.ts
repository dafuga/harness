import { afterEach, expect, it, vi } from 'vitest';
import { completeBatches, writtenContracts } from '../scripts/contract-pipeline/partialSet';
import type { Draft, PlannedModule } from '../scripts/contract-pipeline/pipeline.types';

const modules = ['a', 'b', 'c'].map((id) => ({ id }) as PlannedModule);
const draft = (name: string) => ({ contract: { responsibility: name } }) as Draft;
const batches = (): Promise<(readonly [string, Draft])[]>[] => [
	Promise.resolve([['a', draft('a')] as const]),
	Promise.reject(new Error('Sonnet did not return a contract for b')),
	Promise.resolve([['c', draft('c')] as const])
];

afterEach(() => vi.unstubAllEnvs());

it('stops the set on the first failed writer batch unless keep-going is on', async () => {
	await expect(completeBatches(batches())).rejects.toThrow(
		'Sonnet did not return a contract for b'
	);
});

it('keeps the written contracts, leaves the failed module out and records why', async () => {
	vi.stubEnv('HARNESS_CONTRACT_KEEP_GOING', '1');
	const drafted = new Map((await completeBatches(batches())).flat());
	const events: object[] = [];
	const kept = writtenContracts(
		modules,
		modules.map(({ id }) => drafted.get(id)),
		(event) => events.push(event)
	);
	expect(kept.modules.map(({ id }) => id)).toEqual(['a', 'c']);
	expect(kept.drafts.map(({ contract }) => contract.responsibility)).toEqual(['a', 'c']);
	expect(events).toEqual([
		{
			event: 'contracts-missing',
			units: ['b'],
			reasons: ['Sonnet did not return a contract for b']
		}
	]);
});

it('still fails a set in which no contract could be written', async () => {
	vi.stubEnv('HARNESS_CONTRACT_KEEP_GOING', '1');
	const none = await completeBatches([Promise.reject(new Error('down'))]);
	expect(none).toEqual([[]]);
	expect(() => writtenContracts(modules, [undefined, undefined, undefined], () => {})).toThrow(
		'No contract of the set could be written.'
	);
});

it('passes a complete set through unchanged and records nothing', () => {
	const events: object[] = [];
	const drafts = modules.map(({ id }) => draft(id));
	const kept = writtenContracts(modules, drafts, (event) => events.push(event));
	expect(kept).toEqual({ modules, drafts });
	expect(events).toEqual([]);
});
