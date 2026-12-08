import { expect, test } from 'vitest';
import { describeCommandFailure } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingFailure';

test('names the exit code, signal and last stderr lines of a failed command', () => {
	const error = Object.assign(new Error('x'), {
		code: 75,
		signal: 'SIGTERM',
		stderr: 'a\nb\nc\nlease could not be renewed\n'
	});
	expect(describeCommandFailure(error)).toBe(
		' (exit 75; signal SIGTERM; b | c | lease could not be renewed)'
	);
	expect(describeCommandFailure('boom')).toBe('');
});
