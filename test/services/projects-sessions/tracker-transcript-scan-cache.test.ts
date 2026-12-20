import type * as FsPromises from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { withTranscriptScanner } from '../../support/trackerTranscriptScanner';

const counter = vi.hoisted(() => ({ opens: 0 }));
vi.mock('node:fs/promises', async (importOriginal) => {
	const real = await importOriginal<typeof FsPromises>();
	const open = async (...input: Parameters<typeof real.open>) => {
		counter.opens++;
		return real.open(...input);
	};
	return { ...real, open };
});

const secret = 'GOCSPX-' + 'A'.repeat(24);

test('skips reopening unchanged finished transcripts on subsequent ticks', () =>
	withTranscriptScanner(async (scanner) => {
		scanner.write('no secret here\n');
		await scanner.tick();
		counter.opens = 0;
		await scanner.tick();
		await scanner.tick();
		expect(counter.opens).toBe(0);
		scanner.write(secret + '\n');
		await scanner.tick();
		expect(counter.opens).toBe(1);
		expect(await scanner.items()).toHaveLength(1);
		await scanner.tick();
		expect(counter.opens).toBe(1);
	}));
