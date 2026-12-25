import { rmSync } from 'node:fs';
import { expect, test } from 'vitest';
import { isolatedTransport } from './shared-check-result.fixture';
import { createTempDirectory } from './support/temporary';

const conflicts = ['expired', 'busy', 'exact-worker', 'exact-pull'];
const invalid = ['replay', 'foreign', 'mismatch', 'lost', 'replace', 'disable', 'cancel'];
test.each(['valid', ...conflicts, ...invalid])(
	'MOCK Git pull under the MB2 queue lease with %s',
	async (mode) => {
		const home = await createTempDirectory('shared-check-transport-');
		try {
			const proof = isolatedTransport(home, mode);
			expect(proof.attempted, 'Git-only transport').toBe(false);
			const success = mode === 'valid' || mode === 'expired';
			const expected = success ? 'passed' : undefined;
			expect(proof.offered, 'single active offer').toBe(
				!mode.startsWith('exact-') && mode !== 'busy'
			);
			expect(proof.pending).toEqual(success || mode === 'cancel' ? [] : ['peer']);
			expect(proof.status).toBe(mode === 'cancel' ? 'cancelled' : expected);
			if (mode === 'lost')
				expect(proof.refs).toMatch(/^refs\/harness\/check-inflight\/v1\/[a-f0-9]{40}$/);
			else
				expect(proof.refs).toBe(
					mode === 'replace' || mode === 'busy' ? 'refs/harness/nuc/v1/offer' : ''
				);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	},
	15000
);
