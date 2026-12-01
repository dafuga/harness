// @harness-uid u_hipgrr74v5
import { NativeInstallError } from './NativeInstallError';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { releaseRevision } from '../../packages/desktop/scripts/release-revision';
import { isTrackerRevision } from '../../packages/desktop/src/services/development-tooling/tracker-bundle/trackerRevisionFloor';
import type {
	NativeInstallCommand,
	NativeInstallPlan,
	NativeInstallTarget
} from './nativeInstallPlan.types';

export async function macManifest(app: string) {
	const file = join(app, 'Contents/Resources/app/package.json');
	const manifest: { revision?: unknown; trackerAncestors?: unknown } = JSON.parse(
		await readFile(file, 'utf8')
	);
	if (!isTrackerRevision(manifest.revision))
		throw new NativeInstallError('Mac app revision is unavailable.');
	const ancestors = manifest.trackerAncestors;
	return {
		revision: manifest.revision,
		ancestors: Array.isArray(ancestors) && ancestors.every(isTrackerRevision) ? ancestors : null
	};
}

export async function signedIdentity(path: string, run: NativeInstallCommand, deep = false) {
	await run('/usr/bin/codesign', ['--verify', '--strict', ...(deep ? ['--deep'] : []), path]);
	const { stderr } = await run('/usr/bin/codesign', ['-d', '--verbose=4', path]);
	const signature = /^CDHash=([0-9a-f]{40})$/m.exec(stderr)?.[1];
	if (!signature) throw new NativeInstallError('The artifact has no readable code signature.');
	return signature;
}

async function verifyIphoneArtifact(
	target: Extract<NativeInstallTarget, { kind: 'iphone' }>,
	revision: string,
	run: NativeInstallCommand
) {
	const { stdout } = await run('/usr/bin/plutil', [
		'-convert',
		'json',
		'-o',
		'-',
		join(target.artifact, 'Info.plist')
	]);
	const plist = JSON.parse(stdout);
	const stamp = JSON.parse(
		await readFile(join(target.artifact, 'public/native-release.json'), 'utf8')
	);
	if (
		plist.CFBundleIdentifier !== 'com.dafuga.harness' ||
		plist.CFBundleVersion !== target.build ||
		stamp.revision !== revision
	)
		throw new NativeInstallError(
			'The signed iPhone app does not match the requested bundle, revision and build.'
		);
}

async function hash(path: string): Promise<string> {
	const digest = createHash('sha256');
	for await (const chunk of createReadStream(path)) digest.update(chunk);
	return digest.digest('hex');
}

async function verifyTrackerChecksums(
	target: Extract<NativeInstallTarget, { kind: 'tracker' }>
): Promise<void> {
	const file = join(target.artifact, 'SHA256SUMS');
	const sums = await readFile(file);
	if (createHash('sha256').update(sums).digest('hex') !== target.checksums)
		throw new NativeInstallError('The staged Tracker checksum manifest changed.');
	const lines = sums.toString('utf8').trimEnd().split('\n');
	for (const name of ['harness', 'tracker-shim.sh', 'SOURCE_COMMIT']) {
		const digest = await hash(join(target.artifact, name));
		if (!lines.includes(`${digest}  ${name}`) && !lines.includes(`${digest} *${name}`))
			throw new NativeInstallError(`Tracker checksum mismatch for ${name}.`);
	}
}

export async function verifyNativeArtifact(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	run: NativeInstallCommand
): Promise<readonly string[]> {
	if ((await realpath(target.artifact)) !== target.artifact)
		throw new NativeInstallError('Use the canonical path to the staged artifact.');
	if (target.kind === 'tracker') {
		const executable = join(target.artifact, 'harness');
		if ((await signedIdentity(executable, run)) !== target.signature)
			throw new NativeInstallError('Tracker signature changed.');
		await verifyTrackerChecksums(target);
		if ((await readFile(join(target.artifact, 'SOURCE_COMMIT'), 'utf8')).trim() !== plan.revision)
			throw new NativeInstallError('Tracker source pin does not match the requested revision.');
		return [];
	}
	if ((await signedIdentity(target.artifact, run, true)) !== target.signature)
		throw new NativeInstallError('Native app signature changed.');
	if (target.kind === 'iphone') {
		await verifyIphoneArtifact(target, plan.revision, run);
		return [];
	}
	const manifest = await macManifest(target.artifact);
	if (manifest.revision !== plan.revision || !manifest.ancestors)
		throw new NativeInstallError(
			'Mac candidate is missing its signed Tracker ancestry or has the wrong revision.'
		);
	return manifest.ancestors;
}

/** Stamps the already-built Capacitor web assets before they are copied into the signed app. */
export async function stampIphoneRenderer(renderer: string): Promise<void> {
	await realpath(join(renderer, 'index.html'));
	const revision = releaseRevision();
	await writeFile(join(renderer, 'native-release.json'), `${JSON.stringify({ revision })}\n`);
}
