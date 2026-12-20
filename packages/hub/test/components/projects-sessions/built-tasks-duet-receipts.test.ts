import { expect, test, vi } from 'vitest';
import {
	buildAddTaskMessage as addWork,
	dispatchTrackerChat
} from '../../../src/components/projects-sessions/builtTasksDuetActions';

test.each(['queued', 'refused', 'unconfirmed', 'unrelated'] as const)(
	'Tasks never commits a %s receipt',
	async (status) => {
		const message = addWork('Review work', 'harness', 'work')!;
		const send = vi.fn(async () =>
			status === 'unrelated' ? { id: 'other', status: 'sent' as const } : { id: message.id, status }
		);
		const outcome = await dispatchTrackerChat({ send, message, doneLabel: 'Saved' });
		expect(outcome.ok, 'Only a matching final receipt confirms a task').toBe(false);
		expect(outcome.notice).not.toBe('Saved');
		expect(send).toHaveBeenCalledTimes(1);
	}
);
