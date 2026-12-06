import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import type { Page } from '../../../../test/support/browserTest';
import { buildStamp } from '../../../../src/utils/buildStamp';
import {
	evidenceRequested,
	recordCapture
} from '../../../../src/utils/reports-media/record-capture/recordCapture';

export async function recordModuleScreenshot(page: Page, viewport: string, state = 'available') {
	const directory = process.env.HEADLESS_RUN_ARTIFACTS;
	if (!directory && !evidenceRequested()) return;
	await page.evaluate(() => document.fonts.ready.then(() => {}));
	const file = `module-progress-${state}-${viewport}.png`;
	const bytes = await page.screenshot({ animations: 'disabled' });
	if (evidenceRequested()) {
		const stamp = await page.locator('meta[name="harness-build"]').getAttribute('content');
		const buildId = buildStamp(stamp ?? undefined);
		const revision = process.env.HARNESS_VERIFY_REVISION;
		if (!buildId || !revision)
			throw new Error('Module progress capture needs the verified Hub build stamp.');
		recordCapture(
			{
				evidence: 'module-progress-screen',
				kind: 'screenshot',
				state,
				viewport,
				file,
				mediaType: 'image/png',
				provenance: 'actual-capture',
				server: { buildId, revision }
			},
			bytes
		);
	}
	if (directory) {
		await mkdir(directory, { recursive: true });
		await import('node:fs/promises').then(({ writeFile }) =>
			writeFile(join(directory, file), bytes)
		);
	}
}
