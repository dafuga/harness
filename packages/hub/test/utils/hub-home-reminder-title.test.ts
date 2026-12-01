import { expect, test } from 'vitest';
import { reminderShortTitle } from '../../../reports/src/lib/projects-sessions/hub-home/reminderShortTitle';

test('a command reads as "Run" and its script name', () => {
	expect(
		reminderShortTitle('python3 -I ~/sample/bin/sample-approvals.py --json and report anything')
	).toBe('Run sample approvals');
	expect(reminderShortTitle('~/bin/sample_backup --all')).toBe('Run sample backup');
	expect(reminderShortTitle('./scripts/sync.sh')).toBe('Run sync');
	// With no script to name, the command keeps its own spelling.
	expect(reminderShortTitle('bun run check')).toBe('bun run check');
});

test('a reminder phrase loses its lead-in and keeps only its first sentence', () => {
	expect(reminderShortTitle('Remind me to call the sample marina. They close at 5.')).toBe(
		'Call the sample marina'
	);
	expect(reminderShortTitle('Reminder: renew the sample card (expires in May)')).toBe(
		'Renew the sample card'
	);
	expect(reminderShortTitle('Water the sample plant')).toBe('Water the sample plant');
	// A very short opening is not a sentence to stop at.
	expect(reminderShortTitle('No. 5 sample thing')).toBe('No. 5 sample thing');
});

test('a long title is cut at a word with an ellipsis, and a link becomes its host', () => {
	const long =
		'Check that the sample payer still holds plenty of test funds and that every account is resourced';
	const short = reminderShortTitle(long);
	expect(short).toBe('Check that the sample payer still holds plenty of test funds…');
	expect(short.length).toBeLessThanOrEqual(61);
	expect(reminderShortTitle('Book a sample room at https://example.com/rooms')).toBe(
		'Book a sample room at example.com'
	);
});

test('an empty or bare title is never blank', () => {
	expect(reminderShortTitle('  Remind me to  ')).toBe('Remind me to');
	expect(reminderShortTitle('')).toBe('');
});
