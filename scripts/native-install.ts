// @harness-uid u_wu7fdvimla
import { spawnSync } from 'node:child_process';
import { NativeInstallError } from './native-install/NativeInstallError';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { activateNativeTarget } from './native-install/activateNativeTarget';
import { stampIphoneRenderer } from './native-install/nativeInstallArtifacts';
import {
	nativeInstallEffects,
	nativeInstallRoot,
	requireLocalComputer
} from './native-install/nativeInstallEffects';
import { nativeInstallPlan } from './native-install/nativeInstallPlan';
import {
	nativeInstallStatus,
	requirePrimaryInstalled
} from './native-install/nativeInstallReceipt';
import { runNativeInstallCommand } from './native-install/runNativeInstallCommand';

async function main() {
	const [action, file, targetId, proof, ...extra] = process.argv.slice(2);
	if (action === 'stamp-ios' && file && !targetId) {
		await stampIphoneRenderer(file);
		return;
	}
	if (!file || extra.length || (action !== 'status' && (action !== 'activate' || !targetId)))
		throw new NativeInstallError(
			'Usage: bun scripts/native-install.ts status PLAN [RECEIPT_ROOT] | activate PLAN TARGET [PRIMARY_RECEIPT] | stamp-ios BUILD_DIRECTORY'
		);
	const plan = nativeInstallPlan.parse(JSON.parse(await readFile(file, 'utf8')));
	const home = homedir();
	const root = nativeInstallRoot(home);
	if (action === 'status') {
		if (proof) throw new NativeInstallError('Status accepts one optional receipt root.');
		const status = await Promise.all(
			plan.targets.map((target) => nativeInstallStatus(targetId ?? root, plan, target))
		);
		console.log(JSON.stringify(status, null, 2));
		return;
	}
	const target = plan.targets.find(({ id }) => id === targetId);
	if (!target) throw new NativeInstallError('This release does not have the requested target.');
	await requireLocalComputer(target, home, runNativeInstallCommand);
	if (targetId !== plan.primaryFirst) await requirePrimaryInstalled(plan, root, proof);
	const effects = nativeInstallEffects(plan, target, home, runNativeInstallCommand);
	const receipt = await activateNativeTarget(root, plan, target, effects);
	reportInstalledRelease(target, receipt);
	console.log(JSON.stringify(receipt, null, 2));
}

function reportInstalledRelease(
	target: { kind: string; build?: string },
	receipt: { status: string; revision: string; observedAt?: string }
): void {
	if (receipt.status !== 'installed') return;
	if (target.kind !== 'mac' && target.kind !== 'iphone') return;
	if (!process.env.HARNESS_HUB_ORIGIN?.trim() || !process.env.HARNESS_HUB_TOKEN?.trim()) return;
	const platform = target.kind === 'mac' ? 'macos' : 'ios';
	const build = target.kind === 'iphone' && target.build ? target.build : receipt.revision;
	const args = [
		resolve(import.meta.dirname, 'record-platform-release.ts'),
		'--platform',
		platform,
		'--build',
		build,
		'--status',
		'Live',
		...(receipt.observedAt ? ['--recorded-at', receipt.observedAt] : [])
	];
	const recorded = spawnSync(process.execPath, args, { stdio: 'pipe' });
	if (recorded.status !== 0) {
		console.error(`WARNING: could not record ${platform} release to Hub.`);
	}
}

void main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : 'Native install failed.');
	process.exitCode = 1;
});
