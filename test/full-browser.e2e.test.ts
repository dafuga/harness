import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';

// The path of real full Chrome on Linux, with Xvnc and openbox. The site is synthetic and on this computer.
test.skipIf(!process.env.FULL_BROWSER)(
	'full Chrome answers the same list of requests from outside, and typing stops when the page changes',
	{ timeout: 300_000 },
	async () => {
		const script = 'test/support/test_full_browser_view.py';
		const { stderr } = await promisify(execFile)('python3', [script]);
		expect(stderr).toMatch(/Ran 15 tests[^]*\nOK\n$/u);
	}
);
