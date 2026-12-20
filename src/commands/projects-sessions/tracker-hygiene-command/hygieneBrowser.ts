// @harness-uid u_hak2dumjlg
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { ProcessIdentityAdapter } from '../../../services/agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { HygieneError } from './HygieneError';
import {
	browserIdentity,
	browserMessage,
	hygieneTargetId,
	parseBrowserAddress
} from './hygieneBrowserSession';
import { startHygieneChild, waitForHygiene } from './hygieneChild';
import { beginResource, markResource, readResource, saveResource } from './hygieneLedger';

const automationOrigin = 'http://127.0.0.1:9333';

export async function openHygieneBrowser(
	kind: 'tab' | 'window',
	address = 'about:blank',
	origin: string = automationOrigin,
	options: {
		persistent?: boolean;
		startHolder?: (args: string[], input?: string) => Promise<number>;
	} = {}
) {
	const url = parseBrowserAddress(address);
	const browser = await browserIdentity(origin);
	const entry = beginResource({ kind, browser });
	if (options.persistent) {
		return openPersistentBrowser(
			entry,
			{ kind, address: url.href, origin, browser },
			options.startHolder ?? startHygieneChild
		);
	}
	return openEphemeralBrowser(entry, { kind, url, origin, browser });
}

async function openEphemeralBrowser(
	entry: string,
	config: { kind: 'tab' | 'window'; url: URL; origin: string; browser: string }
) {
	const blank = 'about:blank#harness-' + basename(entry);
	let target: string | undefined;
	try {
		const response = await browserMessage(
			{ browser: config.browser, origin: config.origin },
			'Target.createTarget',
			{ url: blank, hidden: true }
		);
		target = hygieneTargetId.parse(response.targetId);
		saveResource(entry, { kind: config.kind, browser: config.browser, target });
		if (config.url.href !== 'about:blank') {
			if (config.browser !== (await browserIdentity(config.origin)))
				throw new HygieneError('Automation Chrome identity changed.');
			await browserMessage(
				{ browser: config.browser, origin: config.origin },
				'Page.navigate',
				{ url: config.url.href },
				target
			);
		}
		markResource(entry, 'ready');
		return { resource: basename(entry), target };
	} catch (error) {
		if (target) {
			await browserMessage(
				{ browser: config.browser, origin: config.origin },
				'Target.closeTarget',
				{ targetId: target }
			).catch(() => undefined);
		}
		markResource(entry, 'closed');
		throw error;
	}
}

async function openPersistentBrowser(
	entry: string,
	payload: { kind: 'tab' | 'window'; address: string; origin: string; browser: string },
	startHolder: (args: string[], input?: string) => Promise<number>
) {
	try {
		await startHolder(['_browser', entry], JSON.stringify(payload));
		const settled = await waitForHygiene(
			() => existsSync(join(entry, 'ready')) || existsSync(join(entry, 'closed')),
			6000
		);
		if (!settled || !existsSync(join(entry, 'ready'))) {
			throw new HygieneError('Automation Chrome did not open the managed target.');
		}
		const receipt = readBrowserReceipt(entry);
		if (!receipt?.target) {
			throw new HygieneError('Automation Chrome did not record a managed target.');
		}
		return { resource: basename(entry), target: receipt.target };
	} catch (error) {
		await cleanupFailedPersistent(entry, payload.browser, payload.origin);
		throw error;
	}
}

async function cleanupFailedPersistent(entry: string, browser: string, origin: string) {
	if (!existsSync(entry)) return;
	markResource(entry, 'closing');
	const receipt = readBrowserReceipt(entry);
	await closeHygieneBrowser(browser, entry, receipt?.target, origin).catch(() => undefined);
	markResource(entry, 'closed');
}

export async function closeHygieneBrowser(
	browser: string,
	entry: string,
	target?: string,
	origin: string = automationOrigin
) {
	if (existsSync(entry)) markResource(entry, 'closing');
	const receipt = readBrowserReceipt(entry);
	if (browser !== (await browserIdentity(origin)))
		throw new HygieneError('Automation Chrome identity changed.');
	const targets = await browserTargets(browser, origin);
	const identity = resolveTargetId(entry, targets, target ?? receipt?.target);
	if (identity) await closeTargetAndConfirm(browser, origin, identity);
	if (receipt?.pid && receipt.start) await stopBrowserHolder(receipt.pid, receipt.start);
}

function resolveTargetId(
	entry: string,
	targets: { targetId: string; url: string }[],
	known?: string
) {
	const candidate =
		known ?? targets.find(({ url }) => url === 'about:blank#harness-' + basename(entry))?.targetId;
	return candidate && targets.some(({ targetId }) => targetId === candidate)
		? candidate
		: undefined;
}

async function closeTargetAndConfirm(browser: string, origin: string, identity: string) {
	await browserMessage({ browser, origin }, 'Target.closeTarget', { targetId: identity }).catch(
		() => undefined
	);
	const gone = await waitForHygiene(
		async () =>
			!(await browserTargets(browser, origin)).some(({ targetId }) => targetId === identity),
		2000
	);
	if (!gone) throw new HygieneError('Automation Chrome still reports this target.');
}

function readBrowserReceipt(entry: string) {
	try {
		const receipt = readResource(entry);
		return receipt.kind === 'tab' || receipt.kind === 'window' ? receipt : undefined;
	} catch {
		return undefined;
	}
}

async function stopBrowserHolder(pid: number, start: string) {
	const gone = () => {
		const info = new ProcessIdentityAdapter().find(pid);
		return info.exists === false || (info.exists === true && info.startedAt !== start);
	};
	if (await waitForHygiene(gone, 1500)) return;
	if (!gone()) {
		try {
			process.kill(pid, 'SIGTERM');
		} catch {
			return;
		}
	}
	await waitForHygiene(gone, 1500);
}

async function browserTargets(browser: string, origin: string) {
	const response = await browserMessage({ browser, origin }, 'Target.getTargets');
	return z
		.array(z.object({ targetId: hygieneTargetId, url: z.string() }))
		.parse(response.targetInfos);
}
