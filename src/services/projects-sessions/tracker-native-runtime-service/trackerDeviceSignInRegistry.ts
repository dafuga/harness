// @harness-uid u_y5a6lbkgoy
import { randomUUID } from 'node:crypto';
import {
	currentDeviceSignIn,
	deviceSignInLifetimeMs
} from '../../../utils/projects-sessions/trackerDeviceSignIn';
import type {
	DeviceLoginIntent,
	DeviceProviderStatus,
	DeviceSignInPrompt,
	DeviceSignInProvider,
	DeviceSignInRecord
} from '../../../utils/projects-sessions/trackerDeviceSignIn.types';

import { startTrackerProviderSignIn } from '../../../utils/projects-sessions/startTrackerProviderSignIn';
import { trackerMachineSample } from './trackerFleetSampleSchema';
import { trackerProviderLogin } from '../../../utils/projects-sessions/trackerProviderLogin';

type RegistryOptions = {
	providerSignIns?: DeviceSignInProvider[];
	deviceLoginStarts?: DeviceLoginIntent['provider'][];
	probe?: typeof trackerProviderLogin;
};

/** One live attempt per provider, held outside the journal, database and backups. */
export function trackerDeviceSignInRegistry(now: () => number, options: RegistryOptions = {}) {
	const status = providerInventory(now, options);
	const records = new Map<DeviceSignInProvider, DeviceSignInRecord>();
	const attempts = localDeviceAttempts(records, now, status.invalidate);
	const begin = startTrackerProviderSignIn(now, (intent, expiresAt) => {
		const reading = status.inventory().find(({ provider }) => provider === intent.provider);
		if (
			reading?.status !== 'missing' ||
			!reading.canStart ||
			now() - Date.parse(reading.checkedAt) > 120_000
		)
			return undefined;
		return acceptDeviceLogin(records, intent, { now, expiresAt }, status.invalidate);
	});
	return { ...attempts, begin, inventory: status.inventory, refresh: status.refresh };
}

function providerInventory(
	now: () => number,
	{ providerSignIns = [], deviceLoginStarts = [], probe = trackerProviderLogin }: RegistryOptions
) {
	const unique = [...new Set(providerSignIns)];
	let inventory: DeviceProviderStatus[] = [];
	let nextProbe = -Infinity;
	let refresh: Promise<void> | undefined;
	return {
		inventory: () => inventory,
		invalidate: () => (nextProbe = -Infinity),
		refresh() {
			if (refresh || !unique.length || now() < nextProbe) return refresh;
			refresh = Promise.all(
				unique.map(async (provider) => ({
					provider,
					status: await probe(provider),
					checkedAt: new Date(now()).toISOString(),
					...(deviceLoginStarts.some((enabled) => enabled === provider) && {
						canStart: true as const
					})
				}))
			)
				.then((entries) => {
					inventory = entries;
					nextProbe = now() + 60_000;
				})
				.finally(() => {
					refresh = undefined;
				});
			return refresh;
		}
	};
}

function localDeviceAttempts(
	records: Map<DeviceSignInProvider, DeviceSignInRecord>,
	now: () => number,
	invalidate: () => void
) {
	const notices = new Map<DeviceSignInProvider, (id: string) => void>();
	return {
		register(prompt: DeviceSignInPrompt, notice?: (id: string) => void) {
			const remaining = Date.parse(prompt.expiresAt) - now();
			if (remaining <= 0 || remaining > deviceSignInLifetimeMs) return null;
			if (records.get(prompt.provider)?.state === 'starting') return null;
			const id = randomUUID();
			records.set(prompt.provider, { ...prompt, id, state: 'waiting' });
			if (notice) notices.set(prompt.provider, notice);
			else notices.delete(prompt.provider);
			return id;
		},
		approve(provider: DeviceSignInProvider, id: string) {
			const entry = records.get(provider);
			const at = now();
			if (entry?.id !== id || entry.state !== 'waiting' || at >= Date.parse(entry.expiresAt))
				return false;
			notices.get(provider)?.(id);
			notices.delete(provider);
			records.set(provider, {
				id,
				provider,
				...(entry.itemId && { itemId: entry.itemId }),
				expiresAt: entry.expiresAt,
				state: 'approved',
				settledAt: new Date(at).toISOString()
			});
			invalidate();
			return true;
		},
		list() {
			const at = now();
			return [...records].flatMap(([provider, record]) => {
				const current = currentDeviceSignIn(record, at);
				if (current?.state !== 'waiting') notices.delete(provider);
				if (!current) records.delete(provider);
				else if (current !== record) records.set(provider, current);
				return current ?? [];
			});
		}
	};
}

export function readFleetDeviceSignIns(samples: readonly unknown[], now: number) {
	return samples.flatMap((value) => {
		const report = trackerMachineSample.safeParse(value).data;
		if (!report) return [];
		const signIns = (report.device_sign_ins ?? []).flatMap(
			(entry) => currentDeviceSignIn(entry, now) ?? []
		);
		const inventory = report.device_providers ?? [];
		return signIns.length || inventory.length ? [{ node: report.node, signIns, inventory }] : [];
	});
}

function acceptDeviceLogin(
	records: Map<DeviceSignInProvider, DeviceSignInRecord>,
	{ provider, id }: DeviceLoginIntent,
	{ now, expiresAt }: { now: () => number; expiresAt: string },
	invalidateInventory: () => void
) {
	const existing = records.get(provider);
	if (
		existing &&
		(existing.state === 'starting' || existing.state === 'waiting') &&
		Date.parse(existing.expiresAt) > now()
	)
		return undefined;
	records.set(provider, { provider, id, expiresAt, state: 'starting' });
	return {
		waiting(prompt: DeviceSignInPrompt) {
			if (prompt.provider === provider && records.get(provider)?.id === id)
				records.set(provider, { ...prompt, id, state: 'waiting' });
		},
		finish(verified: boolean) {
			const entry = records.get(provider);
			const at = now();
			if (entry?.id !== id || at >= Date.parse(entry.expiresAt)) return;
			const state = verified && entry.state === 'waiting' ? 'approved' : 'failed';
			records.set(provider, {
				provider,
				id,
				expiresAt: entry.expiresAt,
				state,
				settledAt: new Date(at).toISOString()
			});
			invalidateInventory();
		}
	};
}
