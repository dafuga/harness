import { test } from 'vitest';
import { expect } from '../verificationExpect';
import {
	recreatableIgnoredPath,
	trackerWorktreeHold
} from '../../src/utils/projects-sessions/trackerWorktreeRetention';
import type { TrackerWorktreeItem } from '../../src/utils/projects-sessions/trackerWorktreeRetention.types';

const hour = 3_600_000;
const ended = Date.parse('2026-07-01T10:00:00Z');
const token = 'c2f9848d' + 'a'.repeat(56);
const attempt = {
	token,
	run: {
		item_id: 'own',
		state: 'finished',
		queued_at: ended - 2 * hour,
		started_at: ended - hour,
		ended_at: ended
	}
};
const item = (id: string, patch: Partial<TrackerWorktreeItem> = {}): TrackerWorktreeItem => ({
	id,
	status: 'open',
	deleted: false,
	notes: null,
	notes_log: [],
	question: null,
	answer: null,
	blocked_reason: null,
	...patch
});
const note = (text: string, at = ended) => [{ at: new Date(at).toISOString(), node: null, text }];
const hold = (items: TrackerWorktreeItem[], now = ended + 25 * hour) =>
	trackerWorktreeHold(attempt, items, { now, graceHours: 24 });

test('releases a finished run only after the grace period and with a known item', () => {
	expect(hold([item('own')])).toBeNull();
	expect(hold([item('own')], ended + 23 * hour)).toBe('within the grace period');
	expect(hold([])).toBe('item unknown');
	expect(hold([item('own', { status: 'done' })], ended + hour)).toBeNull();
});

test('holds checkouts that open items name, in any text field', () => {
	for (const patch of [
		{ notes_log: note('Preserve the assigned c2f9848d worktree', 0) },
		{ blocked_reason: `waiting; files in /state/attempts/${token}/worktree` },
		{ question: 'May I delete C2F9848D?' }
	]) {
		expect(hold([item('own'), item('other', patch)])).toBe('named by open item other');
		expect(hold([item('own'), item('other', { ...patch, status: 'done' })])).toBeNull();
	}
	// A longer hex string that merely contains the characters is another thing.
	expect(hold([item('own'), item('other', { notes: 'commit 0c2f9848d1' })])).toBeNull();
});

test('holds the checkout an open item resumes from without naming it', () => {
	const resume = { notes_log: note('stopped: watchdog; resume from: this worktree') };
	expect(hold([item('own', resume)])).toBe('its open item has a resume note from this run');
	expect(hold([item('own', { ...resume, status: 'done' })])).toBeNull();
	const later = { notes_log: note('resume from: branch main', ended + 5 * hour) };
	expect(hold([item('own', later)])).toBeNull();
});

test('treats only rebuildable ignored output as disposable', () => {
	for (const path of ['node_modules/', 'node_modules', 'a/dist/', 'x/__pycache__/m.pyc'])
		expect(recreatableIgnoredPath(path), path).toBe(true);
	for (const path of ['.env', 'output/', 'work/', 'data/run.json', 'build', 'notes.log'])
		expect(recreatableIgnoredPath(path), path).toBe(false);
});
