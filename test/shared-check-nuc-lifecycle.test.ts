import {
	existsSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { serve, workerMarker } from '../scripts/shared-checks/checkNucActivation';

let state: string;
let marker: string;

beforeEach(() => {
	state = mkdtempSync(join(tmpdir(), 'mock-queue-'));
	marker = join(state, 'linux-worker');
	writeFileSync(join(state, 'sibling'), 'untouched');
});
afterEach(() => {
	expect(readFileSync(join(state, 'sibling'), 'utf8')).toBe('untouched');
	rmSync(state, { recursive: true, force: true });
});

test('MOCK worker withdraws its marker before unlocking after a failed turn', async () => {
	const release = vi.fn(() => expect(existsSync(marker)).toBe(false));
	const stop = new AbortController();
	await expect(
		serve(
			stop.signal,
			() => workerMarker(state, release),
			async () => {
				expect(readFileSync(marker, 'utf8')).toBe('harbor-mbp-2\n');
				throw new Error('injected');
			}
		)
	).rejects.toThrow('injected');
	expect(release).toHaveBeenCalledOnce();
});

test.each(['existing', 'link', 'replacement', 'edit', 'stop'])(
	'MOCK preserves unrelated state on %s',
	async (mode) => {
		const release = vi.fn();
		const stop = new AbortController();
		if (mode === 'existing') writeFileSync(marker, 'unrelated');
		if (mode === 'link') symlinkSync(join(state, 'sibling'), marker);
		const turn = vi.fn(async () => {
			if (mode === 'replacement') {
				renameSync(marker, join(state, 'old'));
				writeFileSync(marker, 'harbor-mbp-2\n');
			}
			if (mode === 'edit') writeFileSync(marker, 'replacement');
			stop.abort();
		});
		const result = serve(stop.signal, () => workerMarker(state, release), turn);
		if (mode === 'existing' || mode === 'link') {
			await expect(result).rejects.toThrow();
			expect(turn).not.toHaveBeenCalled();
		} else await result;
		expect(release).toHaveBeenCalledOnce();
		if (mode === 'stop') expect(existsSync(marker)).toBe(false);
		else
			expect(readFileSync(marker, 'utf8')).toBe(
				{
					existing: 'unrelated',
					link: 'untouched',
					replacement: 'harbor-mbp-2\n',
					edit: 'replacement'
				}[mode]
			);
	}
);
