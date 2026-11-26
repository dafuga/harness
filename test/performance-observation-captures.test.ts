import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { PerformanceProfileService } from '../src/services/verification-evidence/PerformanceProfileService';
import { captureIndex } from '../src/core/verifyTypes';
import { withTempDir } from './support/temporary';

// Every profiled child process flushes into its check's one bounded capture index.
test('one flush adds one capture index line however many callables it observed', () =>
	withTempDir('harness-observation-captures-', async (folder) => {
		vi.stubEnv('HARNESS_EVIDENCE_DIR', folder);
		vi.stubEnv('TAKE_SCREENSHOT', '1');
		const service = new PerformanceProfileService();
		for (const callable of ['first', 'second', 'third'])
			service.observe({ unit: 'function.sample', workload: 'sample', callable }, () => 1);

		const returned = service.flush();
		const lines = readFileSync(join(folder, captureIndex), 'utf8').trim().split('\n');
		const capture = JSON.parse(readFileSync(join(folder, JSON.parse(lines[0]).file), 'utf8'));
		vi.unstubAllEnvs();

		expect(lines).toHaveLength(1);
		expect(returned).toHaveLength(6);
		expect(capture.measurements).toEqual(returned);
	}));
