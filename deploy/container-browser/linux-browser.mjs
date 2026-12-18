import process from 'node:process';
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { loadPrivateBrowserDriver } from '../../src/workflows/accounts-access/serve-credential-broker/loadPrivateBrowserDriver';
import { serveCredentialBroker } from '../../src/workflows/accounts-access/serveCredentialBroker';

async function start() {
	const state = '/var/lib/harness-browser';
	const socket = state + '/native/broker.sock';
	const uid = execFileSync('/usr/bin/id', ['-u', 'harness-browser-agent'], {
		encoding: 'utf8'
	}).trim();
	const driver = await loadPrivateBrowserDriver(
		'/opt/harness-browser/linux-driver.mjs',
		uid,
		socket
	);
	const broker = await serveCredentialBroker({
		state,
		socket,
		origin: 'https://pb-mac.novaylo.com',
		trust: '/opt/harness-browser/trust.json',
		privateBrowserExecutor: driver.executor
	});
	let closing = false;
	const shutdown = async () => {
		if (closing) return;
		closing = true;
		try {
			await broker.close();
		} catch {
			process.exitCode = 1;
		} finally {
			driver.release();
		}
	};
	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);
}
start().catch(() => {
	console.error('Protected browser startup failed.');
	process.exit(1);
});
