import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadE2eConfigFile } from '../../packages/e2e-gate/src';
import { checkKey } from '../../scripts/shared-checks/checkCache';
import {
	isContainerizedLinuxCheck,
	planContainerE2eCheck
} from '../../scripts/shared-checks/e2eContainerPlan';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('root harness.e2e.json validates and declares container + macOS suites', async () => {
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.e2e.json'));
	expect(config.version).toBe(1);
	expect(config.suites['reports-web']?.runtime).toBe('container');
	expect(config.suites['desktop-electron']?.runtime).toBe('macos-vm');
	expect(config.suites['desktop-electron']?.fallbackRuntime).toBe('macos-host');
});

test('planContainerE2eCheck plans container suites, rejects macOS suites, and keys cache by image+profile+seed', async () => {
	const check = await planContainerE2eCheck(REPO_ROOT, 'reports-web');
	expect(check).not.toBeNull();
	expect(isContainerizedLinuxCheck(check!)).toBe(true);

	const macCheck = await planContainerE2eCheck(REPO_ROOT, 'desktop-electron');
	expect(macCheck).toBeNull();

	const altProfile = await planContainerE2eCheck(REPO_ROOT, 'reports-web', 'bad-lte', 1);
	const altSeed = await planContainerE2eCheck(REPO_ROOT, 'reports-web', 'good-lte', 2);
	const altImage = {
		...check!,
		e2eContainer: { ...check!.e2eContainer!, image: 'ghcr.io/dafuga/harness-e2e:2.0.0' }
	};
	expect(checkKey(check!)).not.toBe(checkKey(altProfile!));
	expect(checkKey(check!)).not.toBe(checkKey(altSeed!));
	expect(checkKey(check!)).not.toBe(checkKey(altImage));
});
