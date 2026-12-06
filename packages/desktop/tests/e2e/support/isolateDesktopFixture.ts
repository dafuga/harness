/**
 * Generates CommonJS preload setup for Electron E2E main-process fixtures so tests never touch
 * host Keychain, live provider CLIs (Claude/Codex/Antigravity), or the developer's Tracker on 7701.
 */
export function isolateDesktopFixture(
	options: { trackerPort?: number; imagePngBase64?: string } = {}
) {
	const trackerPort = options.trackerPort ? String(options.trackerPort) : '';
	const imagePng = options.imagePngBase64 ?? '';
	return `{
		const child = require('node:child_process');
		const util = require('node:util');
		const { execFile, spawn } = child;
		const isTool = (file, name) => String(file) === name || String(file).endsWith('/' + name);
		const blocked = (file) => file === '/usr/bin/security' || isTool(file, 'agy');
		const wrapExecFile = (file, args, ...rest) =>
			blocked(file) ? execFile('/usr/bin/false', [], ...rest) : execFile(file, args, ...rest);
		wrapExecFile[util.promisify.custom] = (file, args, ...rest) =>
			new Promise((resolve, reject) =>
				wrapExecFile(file, args, ...rest, (error, stdout, stderr) =>
					error ? reject(error) : resolve({ stdout, stderr })
				)
			);
		child.execFile = wrapExecFile;
		child.spawn = (command, ...args) =>
			spawn(isTool(command, 'codex') ? '/usr/bin/false' : command, ...args);
		delete process.env.HARNESS_HUB_HOME_PROVIDER_FILE;
		const original = globalThis.fetch;
		const trackerPort = ${JSON.stringify(trackerPort)};
		const imagePng = ${JSON.stringify(imagePng)};
		globalThis.fetch = async (input, init) => {
			const rawUrl = input instanceof Request ? input.url : String(input);
			if (imagePng && rawUrl === 'https://api.openai.com/v1/images/generations') {
				const body = JSON.parse(String(init && init.body));
				if (body.model !== 'gpt-image-2' || !body.prompt.includes('Consequences:'))
					throw new Error('Incorrect image request');
				return new Response(JSON.stringify({ data: [{ b64_json: imagePng }] }));
			}
			const url = new URL(rawUrl);
			if (url.hostname !== '127.0.0.1')
				throw new Error('Fixture fetch must use loopback.');
			if (url.port !== '7701') return original(input, init);
			if (!trackerPort) throw new Error('Fixture fetch isolated from host Tracker.');
			url.port = trackerPort;
			return original(input instanceof Request ? new Request(url, input) : url, init);
		};
	}`;
}
