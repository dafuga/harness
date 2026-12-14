// @harness-uid u_4vh4l462o2
import { NativeInstallError } from './NativeInstallError';
import { join } from 'node:path';
import { withNativeActivationLock } from '../../packages/desktop/src/services/development-tooling/tracker-bundle/nativeActivationLock';
import {
	iphoneBuildReceipt,
	matchesReadback,
	readNativeReceipt,
	receiptMatchesTarget,
	receiptPath,
	saveNativeReceipt
} from './nativeInstallReceipt';
import type {
	NativeInstallEffects,
	NativeInstallPlan,
	NativeInstallReceipt,
	NativeInstallTarget,
	NativeReadback
} from './nativeInstallPlan.types';

function activationRecord(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	previous: NativeReadback,
	old: NativeInstallReceipt | null
): NativeInstallReceipt {
	const startedAt = new Date();
	return {
		release: plan.id,
		target: target.id,
		computer: target.computer,
		kind: target.kind,
		device: target.kind === 'iphone' ? target.device : undefined,
		owner: plan.owner,
		approval: plan.approval,
		artifact: target.artifact,
		signature: target.signature,
		revision: plan.revision,
		rollback: target.rollback,
		previous: old?.previous ?? previous,
		trackerFloor: target.kind === 'tracker' ? previous.revision : (previous.tracker ?? null),
		startedAt: startedAt.toISOString(),
		leaseExpiresAt: new Date(+startedAt + 10 * 60_000).toISOString(),
		status: 'activating',
		interrupted:
			old?.status === 'activating' ? { status: old.status, observed: previous } : old?.interrupted
	};
}

async function observeActivation(
	file: string,
	receipt: NativeInstallReceipt,
	operation: () => Promise<NativeReadback>,
	matches: (value: NativeReadback) => boolean
) {
	try {
		const actual = await operation();
		const status = matches(actual) ? 'installed' : 'unconfirmed';
		const observed = { ...receipt, actual, status, observedAt: new Date().toISOString() } as const;
		await saveNativeReceipt(file, observed);
		if (status === 'unconfirmed')
			throw new NativeInstallError('The target did not report the expected signed revision.');
		return observed;
	} catch (error) {
		const current = await readNativeReceipt(file);
		if (current?.status === 'activating')
			await saveNativeReceipt(file, { ...receipt, status: 'unconfirmed' });
		throw error;
	}
}

async function resolveIphoneBuild(
	root: string,
	target: NativeInstallTarget,
	plan: NativeInstallPlan,
	before: NativeReadback
) {
	if (target.kind !== 'iphone') return { previous: before, index: null, known: false };
	const index = iphoneBuildReceipt(root, target.device, target.build);
	const pinned = await readNativeReceipt(index);
	if (pinned && !matchesReadback(plan, target, pinned.actual ?? { revision: null }))
		throw new NativeInstallError(
			'This iPhone build number already belongs to a different source revision.'
		);
	if (pinned && pinned.signature !== target.signature)
		throw new NativeInstallError(
			'This iPhone build number already belongs to a different signed artifact.'
		);
	const priorBuild = before.build
		? await readNativeReceipt(iphoneBuildReceipt(root, target.device, before.build))
		: null;
	const previous = { ...before, revision: priorBuild?.actual?.revision ?? null };
	return { previous, index, known: pinned !== null };
}

export async function activateNativeTarget(
	root: string,
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	effects: NativeInstallEffects
) {
	const key = target.kind === 'iphone' ? `iphone-${target.device}` : 'mac';
	const file = receiptPath(root, plan, target);
	const result = await withNativeActivationLock(
		join(root, `${key}.lock`),
		async (descriptor) => {
			const old = await readNativeReceipt(file);
			if (old && !receiptMatchesTarget(plan, target, old))
				throw new NativeInstallError('This release target already records a different artifact.');
			const before = await effects.read();
			const { previous, index, known } = await resolveIphoneBuild(root, target, plan, before);
			const receipt = activationRecord(plan, target, previous, old);
			const matches = (observed: NativeReadback) =>
				matchesReadback(plan, target, observed) &&
				(target.kind !== 'mac' || observed.tracker === receipt.trackerFloor);
			await effects.verify(before);
			await saveNativeReceipt(file, receipt);
			const confirmed = await observeActivation(
				file,
				receipt,
				async () => {
					const canReuseIphone =
						known ||
						old?.status === 'installed' ||
						(old?.status === 'activating' && old.previous.build !== before.build);
					if (matches(before) && (!index || canReuseIphone)) return before;
					await effects.activate(descriptor);
					return effects.read();
				},
				matches
			);
			if (index) await saveNativeReceipt(index, confirmed);
			return confirmed;
		},
		effects.waitSeconds
	);
	if (!result)
		throw new NativeInstallError(
			'Another activation is in progress on this device. Try again after it finishes.'
		);
	return result;
}
