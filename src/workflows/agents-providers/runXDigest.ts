// @harness-uid u_cjwknh5i63
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createXFeedProvider } from '../../adapters/agents-providers/x-feed-adapter/createXFeedProvider';
import type {
	XDigestConfig,
	XDigestReport,
	XReadResult
} from '../../core/agents-providers/xDigest.types';
import { XDigestOutboxRepository } from '../../repositories/agents-providers/XDigestOutboxRepository';
import { XDigestStateRepository } from '../../repositories/agents-providers/XDigestStateRepository';
import { ViewerDeviceRepository } from '../../repositories/execution-runtimes/ViewerDeviceRepository';
import { XDigestService } from '../../services/agents-providers/XDigestService';
import { XFeedService } from '../../services/agents-providers/XFeedService';
import { XFeedError } from '../../services/agents-providers/x-feed-service/XFeedError';
import { XDigestConfigValidator } from '../../validators/agents-providers/XDigestConfigValidator';
import { containerBrowserState } from '../execution-runtimes/run-container-browser/containerBrowserPaths';
import type { XDigestRunInput } from './runXDigest.types';
import { xDigestAsk } from './run-x-digest/xDigestAsk';
import { xDigestHome } from './run-x-digest/xDigestHome';

const done = new Set<XDigestReport['status']>(['queued', 'dry-run', 'already-queued']);

/** Prints the outcome and counts only; feed content goes nowhere but the outbox. */
export async function runXDigest(input: XDigestRunInput): Promise<number> {
	const config = new XDigestConfigValidator().parse(
		JSON.parse(await readFile(input.config, 'utf8'))
	);
	const service = createService(config, input);
	let report = await service.run(input);
	for (let minute = 0; report.status === 'attended' && minute < input.wait; minute++) {
		await delay(60_000);
		report = await service.run(input);
	}
	console.log(JSON.stringify(report));
	return done.has(report.status) ? 0 : 1;
}

function outboxPath(configured?: string): string {
	const path = configured ?? '~/.local/share/harness-x-digest/out';
	return resolve(path.replace(/^~(?=\/)/u, homedir()));
}

function createService(config: XDigestConfig, input: XDigestRunInput): XDigestService {
	const viewers = new ViewerDeviceRepository(containerBrowserState(config.profile));
	const state = resolve(input.state ?? join(xDigestHome(), 'state.json'));
	return new XDigestService(config, {
		reader: { read: (scan) => readDigest(scan, input.dryRun === true) },
		state: new XDigestStateRepository(state),
		outbox: new XDigestOutboxRepository(outboxPath(config.outbox)),
		ask: xDigestAsk(config.tracker),
		attended: () => viewers.attended()
	});
}

async function readDigest(scan: number, dryRun: boolean): Promise<XReadResult> {
	const provider = createXFeedProvider(process.env);
	if (provider.mock && !dryRun) {
		throw new XFeedError('mock-forbidden', 'MOCK digest collection requires --dry-run.');
	}
	const service = new XFeedService({ provider });
	try {
		// Reserve one pass for all sources. Its combined result loses mention priority,
		// so read the separate groups from the warm cache before ranking.
		if (!provider.mock) await service.read('all');
		const read = async (source: 'following' | 'forYou' | 'mentions') =>
			(await service.read({ source, limit: scan })).posts;
		const following = await read('following');
		const forYou = await read('forYou');
		const mentions = await read('mentions');
		if (!following.length || !forYou.length)
			throw new XFeedError('malformed', 'X returned an unreadable home feed.');
		return { status: 'ok', feeds: { following, forYou, mentions } };
	} catch (error) {
		if (error instanceof XFeedError && (error.code === 'signed-out' || error.code === 'site-check'))
			return { status: error.code };
		throw error;
	}
}
