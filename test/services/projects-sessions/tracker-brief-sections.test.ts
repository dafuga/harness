import { expect, test } from 'vitest';
import {
	formatTrackerHostBrief,
	trackerLaunchClock
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import { trackerBriefSections } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerBriefSections';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';

const item = {
	id: 'abcdef1234567890',
	title: 'Fix the note cursor bug',
	notes: 'The cursor skips one note. Fix it and add a test.',
	notes_log: [],
	sensitive: false
} as unknown as TrackerItem;
const brief = (patch: Partial<TrackerItem> = {}, node?: string) =>
	formatTrackerHostBrief({ ...item, ...patch }, 'Finish.', { node });

test('a plain task on another computer leaves out every optional section', () => {
	const text = brief({}, 'harbor-mbp-2');
	for (const heading of [
		'## Automation Chrome',
		'## Work on another computer',
		'## Mock mode',
		'## Video evidence'
	])
		expect(text).not.toContain(heading);
	expect(trackerBriefSections(item, 'harbor-mbp-2')).toEqual({
		automationChrome: false,
		remoteWork: false,
		mockMode: false,
		video: false
	});
});

test('each optional section appears only when its launch or task calls for it', () => {
	expect(brief({}, 'daniel-primary-mbp')).toContain('## Automation Chrome (primary Mac)');
	expect(brief({ notes: 'Run the proof on MB2 over ssh.' })).toContain(
		'## Work on another computer'
	);
	expect(brief({ notes_log: [{ at: 'x', node: 'n', text: 'also check grok-box' }] })).toContain(
		'tracker host-work ssh'
	);
	expect(brief({ title: 'Plan the Nudge app feature' })).toContain('use the `mock-mode` skill');
	expect(brief({ notes: 'Attach a screen recording.' })).toContain('## Video evidence');
	expect(brief({ title: 'Update the pricing apparatus docs' })).not.toContain('mock-mode');
});

test('the brief states one handoff rule and keeps the watchdog checkpoint line', () => {
	const text = brief();
	expect(text).toContain("Hand off with a checkpoint note when most of what's loaded");
	expect(text).toContain('or at 150k active context tokens as a backstop');
	expect(text).toContain("don't paste full logs or transcripts");
	expect(text).toContain(
		'at 150,000 active context tokens at the latest), run tracker note abcdef'
	);
	expect(text).toContain('stopped: watchdog context handoff');
	expect(text).not.toContain('8,000 chars');
	expect(text).not.toContain('Neon medium');
});

test('the brief routes missing tools as environment alerts and drops the double-check ritual', () => {
	const text = brief({ title: 'Review database migration' });
	expect(text).toContain('run `tracker alert <id> "environment: …"` then `tracker block`');
	expect(text).not.toContain('Double-check');
	expect(text).toMatch(/approval before anything irreversible/);
	expect(text).toContain('Stop before clicking');
	expect(text).toContain('maps every requirement');
	expect(text).not.toMatch(/\bSTOP\b|\bEVERY\b/);
});

test('the launch clock states only the start, due time and dispatcher caps it knows', () => {
	const start = Date.UTC(2026, 11, 9, 10, 0);
	expect(trackerLaunchClock(start, undefined)).toBe(
		'Started 2026-12-09T10:00:00.000Z. The run ends at 480 min; stalls over 45 min past the due time are stopped.'
	);
	expect(
		trackerLaunchClock(start, '2026-12-09T12:00:00Z', { maxRunMinutes: 240, stallMinutes: 30 })
	).toBe(
		'Started 2026-12-09T10:00:00.000Z. Due 2026-12-09T12:00:00Z. The run ends at 240 min; stalls over 30 min past the due time are stopped.'
	);
});
