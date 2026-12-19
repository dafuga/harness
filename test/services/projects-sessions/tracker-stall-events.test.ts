import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import {
	readTrackerStall,
	trackerTerminalStall
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';

function run(outcome: TrackerRunReceipt['outcome'], reason: string | null): TrackerRunReceipt {
	return { id: 4774, outcome, failure_reason: reason } as TrackerRunReceipt;
}

test('a blocked run finished in a feedback hold journals the structured hold', () => {
	const fields = trackerTerminalStall(run('blocked', 'awaiting answer'), true);
	expect(fields).toEqual({
		session_stall: {
			kind: 'blocked',
			reason: 'awaiting answer',
			identity: '4774',
			awaitingAnswer: true
		}
	});
	expect(readTrackerStall({ fields } as never)).toMatchObject({ awaitingAnswer: true });
});

test('an unexplained blocked run journals no hold', () => {
	const fields = trackerTerminalStall(run('blocked', 'run blocked'));
	expect(fields).toEqual({
		session_stall: { kind: 'blocked', reason: 'run blocked', identity: '4774' }
	});
	expect(readTrackerStall({ fields } as never)).toMatchObject({ reason: 'run blocked' });
	expect(readTrackerStall({ fields } as never)?.awaitingAnswer).toBeUndefined();
});

test('a failed run journals no hold even while an answer is awaited', () => {
	const fields = trackerTerminalStall(run('failed', 'boom'), true);
	expect(fields).toEqual({
		session_stall: { kind: 'failed', reason: 'boom', identity: '4774' }
	});
});
