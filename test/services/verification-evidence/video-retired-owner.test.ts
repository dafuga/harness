import { expect, test } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VideoEvidenceService } from '../../../src/services/verification-evidence/VideoEvidenceService';
import { withTempDir } from '../../support/temporary';
import {
	videoManifest as manifest,
	prepareVideoEvidence as fixture
} from '../../support/videoEvidenceFixture';

async function writeOwner(root: string, id: string, status: string, source: string[]) {
	await writeFile(
		join(root, `specification/units/${id}.json`),
		JSON.stringify({ id, status, owns: { source }, dependencies: [] })
	);
}

test('clip planning ignores a retired tombstone only when an active owner shares the source', async () => {
	await withTempDir('harness-video-retired-', async (root) => {
		await fixture(root);
		await writeFile(join(root, 'src/first.ts'), "import './shared.ts';");
		await writeFile(join(root, 'src/shared.ts'), 'export const shared = 1;');
		await writeOwner(root, 'model.shared-types', 'retired', ['src/shared.ts']);
		expect(() => new VideoEvidenceService(root).plan(manifest)).toThrow(
			/Missing active video owner model\.shared-types/
		);
		await writeOwner(root, 'model.shared', 'active', ['src/shared.ts']);
		const plan = new VideoEvidenceService(root).plan(manifest);
		expect(plan.record).toHaveLength(4);
	});
});
