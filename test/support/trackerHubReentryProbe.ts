/**
 * Runs under Bun, the Tracker release runtime. Real HTTP requests keep arriving while the hub's own
 * host operations run; a handler that starts before an operation returns control is re-entrant.
 */
import { TrackerHostResourceAdapter } from '../../src/adapters/projects-sessions/TrackerHostResourceAdapter';
import { trackerManagedProviderCommand } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import type { TrackerHostResources } from '../../src/utils/projects-sessions/trackerHostResources.types';

let inside = false;
let served = 0;
let reentered = 0;
const server = Bun.serve({
	hostname: '127.0.0.1',
	port: 0,
	fetch() {
		served += 1;
		if (inside) reentered += 1;
		return new Response('ok');
	}
});
const traffic = `while :; do /usr/bin/curl -s -m 2 http://127.0.0.1:${server.port}/ >/dev/null; done`;
const client = Bun.spawn(['/bin/sh', '-c', traffic]);
const profiles = { native: { profile: '/profile', codex: '/bin/codex', claude: '/bin/claude' } };
const launch = {
	platform: 'macos',
	backend: 'native',
	itemId: 'abc123def4',
	node: 'fixture',
	key: 'fixture',
	selection: { provider: 'claude', model: 'm' }
} as never;

function synchronously<Result>(operation: () => Result): Result {
	inside = true;
	try {
		return operation();
	} finally {
		inside = false;
	}
}

try {
	while (!served) await Bun.sleep(5);
	let memoryRead = true;
	let username: string | undefined;
	for (let round = 0; round < 20; round += 1) {
		const host: TrackerHostResources = new TrackerHostResourceAdapter('darwin');
		const started = synchronously(() => ({
			first: host.memory(),
			command: trackerManagedProviderCommand(profiles, launch, '/brief.md', 'darwin')
		}));
		await (host as { refresh?(): Promise<void> }).refresh?.();
		memoryRead &&= typeof host.memory().freePercent === 'number';
		username = (await started.command)?.username;
		await Bun.sleep(5);
	}
	console.log(JSON.stringify({ served: served > 0, reentered, memoryRead, username }));
} finally {
	client.kill();
	await server.stop(true);
}
process.exit(0);
