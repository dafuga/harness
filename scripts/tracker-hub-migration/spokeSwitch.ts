import { writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { z } from 'zod';
import {
	loadTrackerNodeConfig,
	readPrivateJson,
	readPrivateText
} from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import type {
	TrackerNodeConfig,
	TrackerUpstream
} from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { allowedTrackerTransport } from '../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import { writePrivateAtomic } from './bundleHelpers';
import type {
	RollbackTrackerSpokeOptions,
	RollbackTrackerSpokeResult,
	SwitchTrackerSpokeOptions,
	SwitchTrackerSpokeResult,
	TrackerSpokeUpstreamSummary
} from './spokeSwitch.types';

const accessSchema = z.strictObject({
	clientId: z
		.string()
		.min(1)
		.regex(/^[\x21-\x7e]+$/),
	clientSecret: z
		.string()
		.min(1)
		.regex(/^[\x21-\x7e]+$/)
});
const safeTagPattern = /^[a-zA-Z0-9._-]{1,40}$/;

/** Switch a spoke node's tracker.json upstream (+ optional Access/HMAC paths) with backup. */
export function switchTrackerSpoke(options: SwitchTrackerSpokeOptions): SwitchTrackerSpokeResult {
	assertAbsolute(options.configPath, 'configPath');
	if (options.accessFile && options.clearAccessFile) {
		throw new TypeError('Cannot pass both accessFile and clearAccessFile');
	}
	const originalText = readPrivateText(options.configPath);
	const current = requireSpokeConfig(loadTrackerNodeConfig(options.configPath));
	const nextUpstream = buildNextUpstream(current, options, validateUpstreamUrl(options.url));
	const nextSyncSecretFile = validateSyncSecretPath(
		options.syncSecretFile ?? current.syncSecretFile
	);
	const updatedText =
		JSON.stringify(
			{
				...(JSON.parse(originalText) as Record<string, unknown>),
				upstream: nextUpstream,
				syncSecretFile: nextSyncSecretFile
			},
			null,
			'\t'
		) + '\n';
	const before = summarizeSpoke(current);
	const after = summarizeUpstream(nextUpstream, nextSyncSecretFile);
	if (options.dryRun) {
		return {
			action: 'switch',
			dryRun: true,
			configPath: options.configPath,
			node: current.node,
			before,
			after
		};
	}
	const backupPath = createBackupPath(options.configPath, options.tag, options.now);
	writeFileSync(backupPath, originalText, { mode: 0o600, flag: 'wx' });
	writeAndVerifyOrRestore(options.configPath, updatedText, originalText);
	return {
		action: 'switch',
		dryRun: false,
		configPath: options.configPath,
		backupPath,
		node: current.node,
		before,
		after
	};
}

/** Restore tracker.json byte-for-byte from a private backup without touching sibling files. */
export function rollbackTrackerSpoke(
	options: RollbackTrackerSpokeOptions
): RollbackTrackerSpokeResult {
	assertAbsolute(options.configPath, 'configPath');
	assertAbsolute(options.backupPath, 'backupPath');
	const backupText = readPrivateText(options.backupPath);
	const restoredConfig = requireSpokeConfig(loadTrackerNodeConfig(options.backupPath));
	readPrivateText(options.configPath);
	if (!options.dryRun) {
		writePrivateAtomic(options.configPath, backupText);
		loadTrackerNodeConfig(options.configPath);
	}
	return {
		action: 'rollback',
		dryRun: options.dryRun === true,
		configPath: options.configPath,
		backupPath: options.backupPath,
		node: restoredConfig.node,
		restored: summarizeSpoke(restoredConfig)
	};
}

function requireSpokeConfig(
	config: TrackerNodeConfig
): Extract<TrackerNodeConfig, { role: 'spoke' }> {
	if (config.role !== 'spoke') {
		throw new TypeError(
			`Refusing to switch non-spoke config (role=${config.role}); use the Mac hub demotion runbook`
		);
	}
	return config;
}

function validateUpstreamUrl(raw: string): URL {
	const url = new URL(raw);
	if (
		!allowedTrackerTransport(url) ||
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		url.pathname !== '/'
	) {
		throw new TypeError('Tracker upstream requires a clean HTTPS or loopback HTTP origin');
	}
	return url;
}

function buildNextUpstream(
	current: Extract<TrackerNodeConfig, { role: 'spoke' }>,
	options: SwitchTrackerSpokeOptions,
	endpoint: URL
): TrackerUpstream {
	const nextAccessFile = options.clearAccessFile
		? undefined
		: (options.accessFile ?? current.upstream.accessFile);
	if (nextAccessFile) validateAccessFile(nextAccessFile, endpoint);
	const nextNodeScoped =
		options.nodeScoped !== undefined ? options.nodeScoped : current.upstream.nodeScoped;
	if (nextNodeScoped && current.peer) {
		throw new TypeError('A node-scoped Tracker spoke cannot use a peer link');
	}
	return {
		url: endpoint.origin,
		...(nextAccessFile ? { accessFile: nextAccessFile } : {}),
		...(nextNodeScoped !== undefined ? { nodeScoped: nextNodeScoped } : {})
	};
}

function validateAccessFile(accessFile: string, endpoint: URL): void {
	assertAbsolute(accessFile, 'accessFile');
	if (endpoint.protocol !== 'https:') {
		throw new TypeError('Tracker Access credentials require an HTTPS upstream URL');
	}
	accessSchema.parse(readPrivateJson(accessFile));
}

function validateSyncSecretPath(syncSecretFile: string): string {
	assertAbsolute(syncSecretFile, 'syncSecretFile');
	if (readPrivateText(syncSecretFile).trim().length < 16) {
		throw new TypeError('Tracker sync secret file must contain at least 16 characters');
	}
	return syncSecretFile;
}

function createBackupPath(configPath: string, tag?: string, now?: () => Date): string {
	const label = tag ?? 'cf-hub';
	if (!safeTagPattern.test(label)) {
		throw new TypeError('Backup tag must match /^[a-zA-Z0-9._-]{1,40}$/');
	}
	const stamp = Math.floor((now ?? (() => new Date()))().getTime() / 1000);
	return join(dirname(configPath), `tracker.json.bak-${label}-${stamp}`);
}

function writeAndVerifyOrRestore(
	configPath: string,
	updatedText: string,
	originalText: string
): void {
	try {
		writePrivateAtomic(configPath, updatedText);
		loadTrackerNodeConfig(configPath);
	} catch (error) {
		writePrivateAtomic(configPath, originalText);
		throw error;
	}
}

function summarizeSpoke(
	config: Extract<TrackerNodeConfig, { role: 'spoke' }>
): TrackerSpokeUpstreamSummary {
	return summarizeUpstream(config.upstream, config.syncSecretFile);
}

function summarizeUpstream(
	upstream: TrackerUpstream,
	syncSecretFile: string
): TrackerSpokeUpstreamSummary {
	return {
		url: upstream.url,
		...(upstream.accessFile ? { accessFile: upstream.accessFile } : {}),
		...(upstream.nodeScoped !== undefined ? { nodeScoped: upstream.nodeScoped } : {}),
		syncSecretFile
	};
}

function assertAbsolute(path: string, label: string): void {
	if (!isAbsolute(path)) throw new TypeError(`${label} must be an absolute path`);
}
