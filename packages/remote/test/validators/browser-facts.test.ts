import { expect, test } from 'vitest';
import { browserFacts } from '../../src/index';

test('the task, the agent and the state are optional and stay as they are', () => {
	const facts = {
		taskTitle: 'Download the invoice – März 🧾',
		agentName: 'Architect',
		state: 'live'
	};
	for (const value of [facts, { taskTitle: 'x'.repeat(80) }, { state: 'paused' }, {}])
		expect(browserFacts(value)).toEqual(value);
});

test('anything unknown, too long or hidden is refused', () => {
	const titles = ['', ' x', 'x'.repeat(81), 'a\nb', 'a\u202eb', 'a\u200bb', 'a\u2028b', 7, null];
	for (const taskTitle of titles) {
		expect(browserFacts({ taskTitle }), JSON.stringify(taskTitle)).toBeUndefined();
		expect(browserFacts({ agentName: taskTitle })).toBeUndefined();
	}
	for (const value of [{ state: 'open' }, { address: 'shop.example' }, [], null, 'live', undefined])
		expect(browserFacts(value), JSON.stringify(value)).toBeUndefined();
});
