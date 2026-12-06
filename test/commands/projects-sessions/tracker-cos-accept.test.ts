import { expect, test } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';

const by = ['--by', 'Chief of Staff'];

test('review --accept accepts the held block of one item', () => {
	expect(nativeTrackerArgs(['review', 'sample01', '--accept', ...by]).request).toEqual({
		method: 'POST',
		path: '/items/sample01/accept',
		body: {}
	});
});

test('review without --accept still reads, and --accept needs an item', () => {
	expect(nativeTrackerArgs(['review', 'sample01', ...by]).request).toEqual({
		method: 'GET',
		path: '/review/sample01'
	});
	expect(() => nativeTrackerArgs(['review', '--accept', ...by])).toThrow(
		'usage: tracker review <id> --accept'
	);
});
