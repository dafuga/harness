import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	outputTailLimits,
	trackerRunOutputTail
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRunOutputTail';

const now = Date.parse('2026-11-24T04:00:00Z');
const fresh = { now, capturedAt: now - 1_000 };

test('the tail keeps only the newest bounded lines and says it was truncated', () => {
	const raw = Array.from({ length: 100 }, (_, index) => `line ${index}`).join('\n');
	const tail = trackerRunOutputTail(raw, fresh);
	expect(tail.lines).toHaveLength(outputTailLimits.maxLines);
	expect(tail.lines.at(-1)).toBe('line 99');
	expect(tail.lines[0]).toBe(`line ${100 - outputTailLimits.maxLines}`);
	expect(tail).toMatchObject({ truncated: true, redacted: 0, stale: false });
});

test('the tail caps total bytes, not just the line count', () => {
	const row = 'x'.repeat(300);
	const raw = Array.from({ length: 100 }, () => row).join('\n');
	const tail = trackerRunOutputTail(raw, fresh);
	expect(tail.lines.join('\n').length).toBeLessThanOrEqual(outputTailLimits.maxBytes);
	expect(tail.lines.length).toBeLessThan(outputTailLimits.maxLines);
	expect(tail).toMatchObject({ truncated: true });
	expect(tail.lines.at(-1)).toBe(row);
});

test('secret-looking values are replaced and counted, and ANSI controls are removed', () => {
	const token = 'ghp_' + 'a'.repeat(24);
	const raw = [
		`\u001b[32mstarted\u001b[0m`,
		`push with ${token}`,
		'api_key=0123456789abcdef',
		'Authorization: Bearer abc.def.ghi'
	].join('\n');
	const tail = trackerRunOutputTail(raw, fresh);
	expect(tail.lines).toEqual([
		'started',
		'push with [redacted]',
		'[redacted]',
		'Authorization: [redacted]'
	]);
	expect(tail.redacted).toBe(3);
	expect(tail.lines.join('\n')).not.toContain('ghp_');
	expect(tail.lines.join('\n')).not.toContain('abc.def.ghi');
});

test('an over-long line is clipped with an explicit marker', () => {
	const tail = trackerRunOutputTail('y'.repeat(900), fresh);
	expect(tail.lines[0]).toBe(`${'y'.repeat(outputTailLimits.maxLineChars)}…`);
	expect(tail.truncated).toBe(true);
});

test('freshness is reported from the capture time, not the read time', () => {
	const stale = trackerRunOutputTail('ok', {
		now,
		capturedAt: now - outputTailLimits.staleAfterMs - 1
	});
	expect(stale).toMatchObject({ stale: true, truncated: false, lines: ['ok'] });
});
