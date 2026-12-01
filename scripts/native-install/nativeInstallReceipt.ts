// @harness-uid u_fwa75ljyvf
import { NativeInstallError } from './NativeInstallError';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type {
	NativeInstallPlan,
	NativeInstallReceipt,
	NativeInstallTarget,
	NativeReadback
} from './nativeInstallPlan.types';

export function receiptPath(root: string, plan: NativeInstallPlan, target: NativeInstallTarget) {
	return join(root, plan.id, `${target.id}.json`);
}

export async function readNativeReceipt(file: string): Promise<NativeInstallReceipt | null> {
	try {
		return JSON.parse(await readFile(file, 'utf8'));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
}

export async function saveNativeReceipt(
	file: string,
	receipt: NativeInstallReceipt
): Promise<void> {
	await mkdir(dirname(file), { recursive: true, mode: 0o700 });
	const temporary = `${file}.${randomUUID()}.tmp`;
	await writeFile(temporary, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
	await rename(temporary, file);
}

export function matchesReadback(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	observed: NativeReadback
): boolean {
	if (observed.revision !== plan.revision) return false;
	return target.kind === 'iphone'
		? observed.build === target.build
		: observed.signature === target.signature;
}

export function receiptMatchesTarget(
	plan: NativeInstallPlan,
	target: NativeInstallTarget,
	receipt: NativeInstallReceipt
): boolean {
	const { id, computer, signature, kind } = target;
	return (
		receipt.release === plan.id &&
		receipt.target === id &&
		receipt.computer === computer &&
		receipt.revision === plan.revision &&
		receipt.signature === signature &&
		receipt.kind === kind &&
		receipt.device === (target.kind === 'iphone' ? target.device : undefined)
	);
}

export async function nativeInstallStatus(
	root: string,
	plan: NativeInstallPlan,
	target: NativeInstallTarget
) {
	const receipt = await readNativeReceipt(receiptPath(root, plan, target));
	const valid = receipt && receiptMatchesTarget(plan, target, receipt);
	const installed =
		valid &&
		receipt.status === 'installed' &&
		receipt.actual &&
		receipt.observedAt &&
		matchesReadback(plan, target, receipt.actual);
	if (installed) return receipt;
	return {
		release: plan.id,
		target: target.id,
		computer: target.computer,
		kind: target.kind,
		revision: plan.revision,
		status: valid ? 'unconfirmed' : 'pending',
		receipt: valid ? receipt : null
	};
}

export async function requirePrimaryInstalled(
	plan: NativeInstallPlan,
	root: string,
	imported?: string
): Promise<void> {
	const primary = plan.targets.find(({ id }) => id === plan.primaryFirst);
	if (!primary) return;
	const receipt = await readNativeReceipt(imported ?? receiptPath(root, plan, primary));
	if (
		!receipt ||
		receipt.status !== 'installed' ||
		!receipt.observedAt ||
		!receipt.actual ||
		!receiptMatchesTarget(plan, primary, receipt) ||
		!matchesReadback(plan, primary, receipt.actual)
	)
		throw new NativeInstallError(
			'The primary Mac needs its own installed readback for this release first.'
		);
}

export function iphoneBuildReceipt(root: string, device: string, build: string): string {
	if (!/^\d{1,32}$/.test(build))
		throw new NativeInstallError('Invalid installed iPhone build number.');
	return join(root, 'iphone-builds', device, `${build}.json`);
}
