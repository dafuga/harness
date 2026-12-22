import type { TrackerModelRung } from '../../utils/agents-providers/parseTrackerModelSpec.types';

/** Claude versions a tracker item may pin by name, with their price per million tokens. */
export const claudePinnedRungs: readonly TrackerModelRung[] = [
	{
		id: 'fable',
		cli: 'claude',
		model: 'claude-fable-5-2',
		effort: 'high',
		price: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 16 }
	},
	{
		id: 'claude-opus-5-6',
		cli: 'claude',
		model: 'claude-opus-5-6',
		effort: 'high',
		price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 8 }
	},
	{
		id: 'claude-sonnet-5-6',
		cli: 'claude',
		model: 'claude-sonnet-5-6',
		effort: 'medium',
		price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 4 }
	}
];
