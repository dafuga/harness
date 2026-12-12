import { startChainCloud } from './chainCloud';
import { startChainMac } from './chainMac';
import { startChainTracker } from './chainTracker';

async function online(origin: string): Promise<boolean> {
	const reply = await fetch(`${origin}/api/remote/hosts?linked=1`, {
		headers: { 'x-test-session': 'session-browser' }
	});
	const body = (await reply.json()) as { computers?: { online: boolean }[] };
	return Boolean(body.computers?.some((computer) => computer.online));
}

async function linked(origin: string, output: () => string) {
	const deadline = Date.now() + 30_000;
	while (!(await online(origin))) {
		if (Date.now() > deadline)
			throw new Error(`The installed Mac never linked to the Hub.\n${output()}`);
		await new Promise((done) => setTimeout(done, 200));
	}
}

/** Tracker, installed Mac, relay and Hub, joined as production joins them. */
export async function startInstalledChain() {
	const tracker = await startChainTracker();
	const cloud = await startChainCloud().catch((error) => {
		tracker.stop();
		throw error;
	});
	async function stopServices() {
		try {
			await cloud.stop();
		} finally {
			tracker.stop();
		}
	}
	const mac = await startChainMac(cloud.origin, tracker.origin).catch(async (error) => {
		await stopServices();
		throw error;
	});
	async function stop() {
		try {
			await mac.stop();
		} finally {
			await stopServices();
		}
	}
	try {
		await linked(cloud.origin, mac.output);
		return { tracker, cloud, mac, stop };
	} catch (error) {
		await stop();
		throw error;
	}
}
