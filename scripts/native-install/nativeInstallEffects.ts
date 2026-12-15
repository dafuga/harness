// @harness-uid u_m3j5pldz4r
import { NativeInstallError } from './NativeInstallError';
import { dirname, resolve } from 'node:path';
import { trackerBundleLayout } from '../../packages/desktop/src/services/development-tooling/tracker-bundle/trackerBundleLayout';
import { verifyNativeArtifact } from './nativeInstallArtifacts';
import { installedMacApp, readNativeTarget } from './nativeInstallReadback';
import type {
	NativeInstallCommand,
	NativeInstallEffects,
	NativeInstallPlan,
	NativeInstallTarget,
	NativeReadback
} from './nativeInstallPlan.types';

const lsregister =
	'/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

async function protectTracker(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	prior: NativeReadback,
	context: { ancestors: readonly string[]; run: NativeInstallCommand }
): Promise<void> {
	if (
		target.kind === 'mac' &&
		prior.tracker &&
		prior.tracker !== plan.revision &&
		!context.ancestors.includes(prior.tracker)
	)
		throw new NativeInstallError(
			`The Mac candidate does not contain installed Tracker revision ${prior.tracker}.`
		);
	if (target.kind !== 'tracker' || prior.revision === plan.revision) return;
	if (target.rollbackFrom) {
		if (prior.revision !== target.rollbackFrom)
			throw new NativeInstallError('The approved rollback baseline changed.');
		await context.run('/usr/bin/git', [
			'merge-base',
			'--is-ancestor',
			plan.revision,
			prior.revision
		]);
	} else if (prior.revision) {
		await context.run('/usr/bin/git', [
			'merge-base',
			'--is-ancestor',
			prior.revision,
			plan.revision
		]);
	}
}

export function nativeInstallEffects(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	home: string,
	run: NativeInstallCommand
): NativeInstallEffects {
	return {
		waitSeconds: 5 * 60,
		read: () => readNativeTarget(plan, target, home, run),
		verify: async (previous) => {
			const ancestors = await verifyNativeArtifact(plan, target, run);
			if (
				target.kind === 'iphone' &&
				previous.build &&
				BigInt(previous.build) > BigInt(target.build)
			)
				throw new NativeInstallError('The physical iPhone already carries a newer build.');
			await protectTracker(plan, target, previous, { ancestors, run });
		},
		activate: async (descriptor) => {
			if (target.kind === 'iphone') {
				await run(
					'/usr/bin/xcrun',
					[
						'devicectl',
						'device',
						'install',
						'app',
						'--device',
						target.device,
						'--timeout',
						'180',
						target.artifact
					],
					descriptor
				);
				return;
			}
			const [program, ...args] = target.activate;
			if (target.kind !== 'mac') {
				await run(program, args, descriptor);
				return;
			}
			// The approved activation can move the staged bundle, so retire its path first.
			try {
				if (resolve(target.artifact) !== installedMacApp)
					await run(lsregister, ['-u', target.artifact], descriptor);
				await run(program, args, descriptor);
			} finally {
				await run(lsregister, ['-f', installedMacApp], descriptor);
			}
		}
	};
}

export async function requireLocalComputer(
	target: NativeInstallTarget,
	home: string,
	run: NativeInstallCommand
): Promise<void> {
	const { stdout } = await run(trackerBundleLayout(home).entry, ['status']);
	const node: unknown = JSON.parse(stdout).node;
	if (node !== target.computer || (target.kind === 'iphone' && node !== 'daniel-primary-mbp'))
		throw new NativeInstallError(
			'Run this on the declared release computer. Physical iPhone activation uses the primary Mac.'
		);
}

export function nativeInstallRoot(home: string) {
	return dirname(trackerBundleLayout(home).lock);
}
