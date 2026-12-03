import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	writeFailureMessage,
	writeSentMessage
} from '../../packages/desktop/src/lib/development-tooling/tracker-inbox/trackerInboxMessages';

const unitId = 'desktop.module.development-tooling-tracker-inbox-tracker-inbox-messages';

test('Words Mac write failures', () => {
	const invalid = writeFailureMessage('invalidInput', 'mac');
	const missing = writeFailureMessage('noLocalMatch', 'mac');
	const unknown = writeFailureMessage(undefined, 'mac');
	expect(invalid).toBe('Enter up to 512 bytes of text and review it again.');
	expect(missing).toBe('This Tracker item is unavailable.');
	expect(unknown).toBe('Tracker could not confirm the write. Review the item before retrying.');
	recordExampleCases(
		{
			unitId,
			symbol: 'writeFailureMessage',
			state: 'words-mac-write-failures',
			evidence: 'examples-cases',
			file: 'words-mac-write-failures.json'
		},
		[
			{
				name: 'invalid input asks for shorter text on Mac',
				input: { code: 'invalidInput', mode: 'mac' },
				output: invalid
			},
			{
				name: 'missing local match reports an unavailable item on Mac',
				input: { code: 'noLocalMatch', mode: 'mac' },
				output: missing
			},
			{
				name: 'absent code (undefined) gives the generic Mac message',
				input: { code: null, mode: 'mac' },
				output: unknown
			}
		]
	);
});

test('Words phone write failures with the phone default', () => {
	const queued = writeFailureMessage('queueFull');
	const conflict = writeFailureMessage('writeConflict', 'phone');
	expect(queued).toBe('100 writes are already waiting. Review them below first.');
	expect(conflict).toBe('The write did not go through. Nothing was queued.');
	recordExampleCases(
		{
			unitId,
			symbol: 'writeFailureMessage',
			state: 'words-phone-write-failures-with-the-phone-default',
			evidence: 'examples-cases',
			file: 'words-phone-write-failures-with-the-phone-default.json'
		},
		[
			{
				name: 'omitted mode defaults to phone and reports a full queue',
				input: { code: 'queueFull' },
				output: queued
			},
			{
				name: 'unmapped phone code falls back to the nothing-queued message',
				input: { code: 'writeConflict', mode: 'phone' },
				output: conflict
			}
		]
	);
});

test('Words sent writes per surface', () => {
	const snooze = writeSentMessage('remind', 'mac');
	const note = writeSentMessage('note');
	expect(snooze).toBe('Snooze saved to Tracker.');
	expect(note).toBe(
		'Note confirmed and queued. It reaches the Tracker when this phone is connected.'
	);
	recordExampleCases(
		{
			unitId,
			symbol: 'writeSentMessage',
			state: 'words-sent-writes-per-surface',
			evidence: 'examples-cases',
			file: 'words-sent-writes-per-surface.json'
		},
		[
			{
				name: 'snooze on Mac reports it was saved to Tracker',
				input: { action: 'remind', mode: 'mac' },
				output: snooze
			},
			{
				name: 'note with omitted mode reports it is queued for the phone',
				input: { action: 'note' },
				output: note
			}
		]
	);
});
