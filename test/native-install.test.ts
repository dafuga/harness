import { nativeInstallEffects } from '../scripts/native-install/nativeInstallEffects';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createTempDirectory } from './support/temporary';
import { activateNativeTarget } from '../scripts/native-install/activateNativeTarget';
import { nativeInstallPlan } from '../scripts/native-install/nativeInstallPlan';
import {
	nativeInstallStatus,
	receiptPath,
	requirePrimaryInstalled,
	saveNativeReceipt
} from '../scripts/native-install/nativeInstallReceipt';
import type {
	NativeInstallReceipt,
	NativeInstallTarget,
	NativeReadback
} from '../scripts/native-install/nativeInstallPlan.types';

const revision = 'a'.repeat(40);
const signature = 'c'.repeat(40);
const old = { revision: 'b'.repeat(40), signature: 'd'.repeat(40) };
const current = { revision, signature };
const artifact = {
	signature,
	artifact: '/private/tmp/signed.app',
	rollback: 'approved prior artifact'
};
const plan = nativeInstallPlan.parse({
	id: 'release',
	owner: 'MOCK owner',
	revision,
	approval: 'MOCK approval',
	primaryFirst: 'primary',
	targets: [
		{
			...artifact,
			kind: 'mac',
			id: 'primary',
			computer: 'daniel-primary-mbp',
			activate: ['/mock']
		},
		{ ...artifact, kind: 'mac', id: 'mb2', computer: 'harbor-mbp-2', activate: ['/mock'] },
		{
			...artifact,
			kind: 'tracker',
			id: 'tracker',
			computer: 'daniel-primary-mbp',
			activate: ['/mock'],
			checksums: 'f'.repeat(64)
		},
		{
			...artifact,
			kind: 'iphone',
			id: 'phone',
			computer: 'daniel-primary-mbp',
			build: '20261129190000',
			device: '20f7e51d-d1ea-456d-a653-00f9a3698363'
		}
	]
});
const roots: string[] = [];
afterEach(async () => {
	await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function stateRoot() {
	const root = await createTempDirectory('harness-native-install-MOCK-');
	roots.push(root);
	return root;
}
const darwin = test.runIf(process.platform === 'darwin');

darwin(
	'records each device independently and refuses to finish without exact readback',
	async () => {
		const root = await stateRoot();
		const [primary, mb2, , phone] = plan.targets;
		let actual: NativeReadback = { ...old, tracker: old.revision };
		const effects = {
			read: async () => actual,
			verify: async () => {},
			activate: async () => {
				actual = { ...current, tracker: old.revision };
			}
		};
		await expect(requirePrimaryInstalled(plan, root)).rejects.toThrow('primary Mac needs its own');
		await activateNativeTarget(root, plan, primary, effects);
		await expect(requirePrimaryInstalled(plan, root)).resolves.toBeUndefined();
		await expect(
			requirePrimaryInstalled({ ...plan, revision: old.revision }, root)
		).rejects.toThrow('primary Mac needs its own');
		const status = () =>
			Promise.all([primary, mb2, phone].map((target) => nativeInstallStatus(root, plan, target)));
		expect((await status()).map(({ status }) => status)).toEqual([
			'installed',
			'pending',
			'pending'
		]);
		expect(await nativeInstallStatus(root, plan, primary)).toMatchObject({
			trackerFloor: old.revision,
			previous: { revision: old.revision },
			actual: current
		});

		await expect(
			activateNativeTarget(root, plan, phone, {
				...effects,
				read: async () => ({ revision: null, build: '20261129180000' }),
				activate: async () => {}
			})
		).rejects.toThrow('did not report the expected signed revision');
		expect((await status()).map(({ status }) => status)).toEqual([
			'installed',
			'pending',
			'unconfirmed'
		]);
	}
);

async function saveInterruptedAttempt(root: string, tracker: NativeInstallTarget) {
	const file = receiptPath(root, plan, tracker);
	const stale: NativeInstallReceipt = {
		release: plan.id,
		target: tracker.id,
		computer: tracker.computer,
		kind: tracker.kind,
		revision,
		signature,
		owner: plan.owner,
		approval: plan.approval,
		artifact: tracker.artifact,
		previous: old,
		trackerFloor: old.revision,
		startedAt: '2026-01-01T00:00:00Z',
		leaseExpiresAt: '2026-01-01T00:10:00Z',
		status: 'activating',
		rollback: tracker.rollback
	};
	await saveNativeReceipt(file, stale);
	return file;
}

darwin(
	'shares the Mac lock with standalone Tracker and reconciles a killed activation',
	async () => {
		const root = await stateRoot();
		const [primary, , tracker, phone] = plan.targets;
		const file = await saveInterruptedAttempt(root, tracker);
		// The kernel lock survives for as long as any activation subprocess owns the descriptor.
		const holder = spawn(
			'/usr/bin/lockf',
			['-k', join(root, 'mac.lock'), '/bin/sh', '-c', 'printf "%s" "$$"; exec /bin/cat >/dev/null'],
			{ stdio: ['pipe', 'pipe', 'ignore'] }
		);
		let worker: number | undefined;
		try {
			const [event] = await once(holder.stdout, 'data');
			worker = Number(String(event));
			expect(worker).toBeGreaterThan(1);
			const effects = {
				read: async () => {
					throw new Error('Must not read or write on a busy Mac');
				},
				verify: async () => {},
				activate: async () => {}
			};
			for (const target of [primary, tracker])
				await expect(activateNativeTarget(root, plan, target, effects)).rejects.toThrow(
					'in progress'
				);

			await expect(
				activateNativeTarget(root, plan, phone, {
					...effects,
					read: async () => ({ revision, build: '20261129190000' })
				})
			).resolves.toMatchObject({ status: 'installed' });
		} finally {
			// Kill the worker while the stale receipt and lock inode are still present.
			const exited = once(holder, 'exit');
			if (worker && worker > 1) process.kill(worker, 'SIGKILL');
			holder.stdin.end();
			await exited;
		}

		await activateNativeTarget(root, plan, tracker, {
			read: async () => current,
			verify: async () => {},
			activate: async () => {
				throw new Error('Do not reinstall when readback matches');
			}
		});
		expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
			status: 'installed',
			previous: old,
			actual: current,
			interrupted: { status: 'activating', observed: current }
		});
	}
);

test('Mac activation retires staging before moving and refreshes the installed registration', async () => {
	const register =
		'/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
	const calls: string[][] = [];
	const effects = nativeInstallEffects(plan, plan.targets[0], '/mock', async (program, args) => {
		calls.push([program, ...args]);
		return { stdout: '', stderr: '' };
	});
	await effects.activate(3);
	expect(calls, 'Mac registration sequence').toEqual([
		[register, '-u', artifact.artifact],
		['/mock'],
		[register, '-f', '/Applications/Harness.app']
	]);
});
