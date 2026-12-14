// @harness-uid u_wu7fdvimla
import { NativeInstallError } from './native-install/NativeInstallError';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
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
	console.log(JSON.stringify(receipt, null, 2));
}

void main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : 'Native install failed.');
	process.exitCode = 1;
});
