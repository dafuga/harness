// @harness-uid u_hpvdiqfxlv
import { NativeInstallError } from './NativeInstallError';
import { lstat, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	trackerBundleLayout,
	trackerLabel
} from '../../packages/desktop/src/services/development-tooling/tracker-bundle/trackerBundleLayout';
import { trackerSourceRevision } from '../../packages/desktop/src/services/development-tooling/tracker-bundle/trackerRevisionFloor';
import { macManifest, signedIdentity } from './nativeInstallArtifacts';
import type {
	NativeInstallCommand,
	NativeInstallPlan,
	NativeInstallTarget,
	NativeReadback
} from './nativeInstallPlan.types';

export const installedMacApp = '/Applications/Harness.app';
const iphoneBundle = 'com.dafuga.harness';

async function exists(path: string): Promise<boolean> {
	try {
		await lstat(path);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
		throw error;
	}
}

/** A configured agent needs a running process and matching executable, config and CLI link. */
async function trackerReadback(home: string, run: NativeInstallCommand): Promise<NativeReadback> {
	const layout = trackerBundleLayout(home);
	if (!(await exists(layout.agent))) {
		if (await exists(layout.launcher))
			throw new NativeInstallError('Tracker CLI exists without a service readback.');
		return { revision: null };
	}
	const { stdout: configured } = await run('/usr/bin/plutil', [
		'-extract',
		'ProgramArguments.0',
		'raw',
		'-o',
		'-',
		layout.agent
	]);
	const { stdout: live } = await run('/bin/launchctl', [
		'print',
		`gui/${process.getuid?.()}/${trackerLabel}`
	]);
	const executable = /^\s*program = (.+)$/m.exec(live)?.[1]?.trim();
	const pid = /^\s*pid = ([1-9][0-9]*)$/m.exec(live)?.[1];
	if (
		!executable ||
		!pid ||
		executable !== configured.trim() ||
		(await realpath(layout.launcher)) !== (await realpath(executable))
	)
		throw new NativeInstallError('The running Tracker, LaunchAgent and launcher do not agree.');
	const revision = await trackerSourceRevision(executable);
	if (!revision)
		throw new NativeInstallError('Could not read the running Tracker source revision.');
	return { revision, signature: await signedIdentity(executable, run) };
}

async function iphoneReadback(
	target: Extract<NativeInstallTarget, { kind: 'iphone' }>,
	revision: string,
	run: NativeInstallCommand
): Promise<NativeReadback> {
	const temp = await mkdtemp(join(tmpdir(), 'harness-iphone-readback-'));
	const file = join(temp, 'apps.json');
	try {
		await run('/usr/bin/xcrun', [
			'devicectl',
			'device',
			'info',
			'apps',
			'--device',
			target.device,
			'--bundle-id',
			iphoneBundle,
			'--timeout',
			'30',
			'--json-output',
			file
		]);
		const { result } = JSON.parse(await readFile(file, 'utf8'));
		if (result?.deviceIdentifier?.toLowerCase() !== target.device || !Array.isArray(result.apps))
			throw new NativeInstallError('Readback did not identify the requested physical iPhone.');
		const apps = result.apps.filter(
			(app: { bundleIdentifier?: string }) => app.bundleIdentifier === iphoneBundle
		);
		if (apps.length === 0) return { revision: null };
		const build: unknown = apps[0].bundleVersion;
		if (apps.length !== 1 || typeof build !== 'string' || !/^\d+$/.test(build))
			throw new NativeInstallError('The iPhone did not report one installed Harness build number.');
		return { build, revision: build === target.build ? revision : null };
	} finally {
		await rm(temp, { recursive: true, force: true });
	}
}

export async function readNativeTarget(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	home: string,
	run: NativeInstallCommand
): Promise<NativeReadback> {
	if (target.kind === 'iphone') return iphoneReadback(target, plan.revision, run);
	const tracker = await trackerReadback(home, run);
	if (target.kind === 'tracker') return tracker;
	if (!(await exists(installedMacApp))) return { revision: null, tracker: tracker.revision };
	return {
		revision: (await macManifest(installedMacApp)).revision,
		signature: await signedIdentity(installedMacApp, run, true),
		tracker: tracker.revision
	};
}
