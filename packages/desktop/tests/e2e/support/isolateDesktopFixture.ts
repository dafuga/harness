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
		const fs = require('node:fs');
		const util = require('node:util');
		const { execFile, execFileSync, spawn, spawnSync } = child;
		const falseBin = fs.existsSync('/usr/bin/false') ? '/usr/bin/false' : '/bin/false';
		const isTool = (file, name) => String(file) === name || String(file).endsWith('/' + name);
		const blocked = (file) =>
			file === '/usr/bin/security' ||
			isTool(file, 'agy') ||
			isTool(file, 'codex') ||
			isTool(file, 'claude');
		const wrapExecFile = (file, ...rest) => {
			if (!blocked(file)) return execFile(file, ...rest);
			const forwarded = Array.isArray(rest[0]) ? [[], ...rest.slice(1)] : [[], ...rest];
			return execFile(falseBin, ...forwarded);
		};
		wrapExecFile[util.promisify.custom] = (file, ...rest) =>
			new Promise((resolve, reject) =>
				wrapExecFile(file, ...rest, (error, stdout, stderr) =>
					error ? reject(error) : resolve({ stdout, stderr })
				)
			);
		child.execFile = wrapExecFile;
		child.execFileSync = (file, ...rest) => {
			if (!blocked(file)) return execFileSync(file, ...rest);
			const forwarded = Array.isArray(rest[0]) ? [[], ...rest.slice(1)] : [[], ...rest];
			return execFileSync(falseBin, ...forwarded);
		};
		child.spawn = (command, ...args) =>
			blocked(command) ? spawn(falseBin, [], ...(Array.isArray(args[0]) ? args.slice(1) : args)) : spawn(command, ...args);
		child.spawnSync = (command, ...args) =>
			blocked(command) ? spawnSync(falseBin, [], ...(Array.isArray(args[0]) ? args.slice(1) : args)) : spawnSync(command, ...args);
		delete process.env.HARNESS_HUB_HOME_PROVIDER_FILE;
		const original = globalThis.fetch;
		const trackerPort = ${JSON.stringify(trackerPort)};
		const imagePng = ${JSON.stringify(imagePng)};
		const isLoopback = (host) => host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
		globalThis.fetch = async (input, init) => {
			const rawUrl = input instanceof Request ? input.url : String(input);
			if (imagePng && rawUrl === 'https://api.openai.com/v1/images/generations') {
				const rawBody = init && init.body !== undefined ? String(init.body) : input instanceof Request ? await input.clone().text() : '';
				const body = JSON.parse(rawBody);
				if (body.model !== 'gpt-image-2' || !body.prompt.includes('Consequences:'))
					throw new Error('Incorrect image request');
				return new Response(JSON.stringify({ data: [{ b64_json: imagePng }] }));
			}
			const url = new URL(rawUrl);
			if (!isLoopback(url.hostname))
				throw new Error('Fixture fetch must use loopback.');
			if (url.port !== '7701') return original(input, init);
			if (!trackerPort) throw new Error('Fixture fetch isolated from host Tracker.');
			url.port = trackerPort;
			return original(input instanceof Request ? new Request(url, input) : url, init);
		};
	}`;
}
