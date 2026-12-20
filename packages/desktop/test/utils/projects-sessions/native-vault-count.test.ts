import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { readVaultPendingCount } from '../../../src/utils/projects-sessions/nativePersonalActions';

const plugin = vi.hoisted(() => ({ available: vi.fn(), pendingCount: vi.fn() }));
vi.mock('@capacitor/core', () => ({
	Capacitor: { isPluginAvailable: plugin.available },
	registerPlugin: () => ({ pendingCount: plugin.pendingCount })
}));

test('native Vault omits unconfirmed alert and view-scoped counts', () => {
	const native = (file: string) =>
		readFileSync(new URL(`../../../ios/App/App/Vault/App/${file}.swift`, import.meta.url), 'utf8');
	const bridge = native('HarnessVaultPlugin')
		.split('@objc func pendingCount')[1]
		.split('@objc func open')[0];
	expect(bridge).toContain('call.resolve(VaultPendingCountResult.unpaired.dictionary())');
	expect(bridge).toContain('await Self.readVerifiedPendingCount()');
	expect(bridge).toContain('call.resolve(result.dictionary())');
	expect(native('HarnessVaultPlugin')).toContain('await VaultPendingCountProjection.aggregate(');
	const projection = native('../Core/VaultPendingCountProjection');
	expect(projection).toContain('if let count, paired, verified, !stale, count >= 0');
	expect(native('HarnessVaultPlugin')).not.toContain('getDeliveredNotifications');
	expect(bridge).not.toContain('VaultNotifications.shared.pendingCount');
	expect(native('VaultRootView+Polling')).not.toContain('notifications.pendingCount');
	expect(native('VaultNotifications')).not.toContain('var pendingCount');
});

test('an absent, failing, unverified, unpaired, or stale Vault provider never reports a count', async () => {
	plugin.available.mockReturnValue(false);
	expect(await readVaultPendingCount()).toBeUndefined();
	plugin.available.mockReturnValue(true);
	plugin.pendingCount.mockRejectedValueOnce(new Error('unavailable'));
	expect(await readVaultPendingCount()).toBeUndefined();
	for (const payload of [
		{},
		{ count: 0 },
		{ count: 2 },
		{ count: 2, paired: false, verified: true },
		{ count: 2, paired: true, verified: false },
		{ count: 2, paired: true, verified: true, stale: true },
		{ count: -1, paired: true, verified: true },
		{ count: 1.5, paired: true, verified: true },
		{ count: Infinity, paired: true, verified: true },
		{ count: Number.NaN, paired: true, verified: true },
		{ count: undefined, paired: true, verified: true },
		{ count: '0', paired: true, verified: true }
	]) {
		plugin.pendingCount.mockResolvedValueOnce(payload);
		expect(await readVaultPendingCount()).toBeUndefined();
	}
});

test('only verified paired native data can confirm zero or a positive count', async () => {
	plugin.available.mockReturnValue(true);
	for (const count of [0, 2]) {
		plugin.pendingCount.mockResolvedValueOnce({ count, paired: true, verified: true });
		expect(await readVaultPendingCount()).toBe(count);
	}
});
