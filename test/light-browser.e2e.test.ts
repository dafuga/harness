import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';

// The path of the real light browser. The site is synthetic and on this computer.
test.skipIf(!process.env.LIGHT_BROWSER)(
	'the light browser answers its fixed list of requests and nothing else',
	{ timeout: 60_000 },
	async () => {
		const script = 'test/support/test_light_browser.py';
		const { stderr } = await promisify(execFile)('python3', [script]);
		expect(stderr).toMatch(/Ran 9 tests[^]*\nOK\n$/u);
	}
);
