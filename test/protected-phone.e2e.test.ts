import { rmSync } from 'node:fs';
import { test } from 'vitest';
import { createTempDirectory } from './support/temporary';
import { isolatedFlow } from './support/credential-vault/protected-flow/fixture';
import { compile, runPhone } from './support/credential-vault/protected-flow/runner';
import { deployedFlow, ingress } from './support/credential-vault/protected-flow/deployed';

async function exercise(live: boolean) {
	const root = await createTempDirectory('pf-', '/tmp');
	try {
		const flow = live ? await deployedFlow(root) : await isolatedFlow(root);
		try {
			await runPhone(compile(root, flow.pin), flow);
		} finally {
			await flow.close();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test.runIf(process.env.HARNESS_PROTECTED_LIVE === '1' && process.platform === 'darwin')(
	'isolated Swift phone binds, unlocks, relocks, approves and revokes a six-digit grant',
	() => exercise(false),
	300000
);
test.runIf(process.env.HARNESS_PROTECTED_LIVE === '1')(
	'Cloudflare TEST through the native Hub session, private broker and Duet Worker',
	async () => {
		await ingress();
		await exercise(true);
	},
	480000
);
