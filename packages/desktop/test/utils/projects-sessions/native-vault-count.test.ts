import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { readVaultPendingCount } from '../../../src/utils/projects-sessions/nativePersonalActions';

const plugin = vi.hoisted(() => ({ available: vi.fn(), pendingCount: vi.fn() }));
vi.mock('@capacitor/core', () => ({
	Capacitor: { isPluginAvailable: plugin.available },
	registerPlugin: () => ({ pendingCount: plugin.pendingCount })
}));

test('an absent or failing Vault provider never reports an empty inbox', async () => {
	// Delivered alerts can survive a decision and the last poll can outlive the Vault.
	const native = (file: string) =>
		readFileSync(new URL(`../../../ios/App/App/Vault/App/${file}.swift`, import.meta.url), 'utf8');
	const bridge = native('HarnessVaultPlugin')
		.split('@objc func pendingCount')[1]
		.split('@objc func open')[0];
	expect(bridge).toContain('call.resolve([:])');
	expect(bridge).not.toContain('getDeliveredNotifications');
	expect(bridge).not.toContain('VaultNotifications.shared.pendingCount');
	expect(native('VaultRootView+Polling')).not.toContain('notifications.pendingCount');
	expect(native('VaultNotifications')).not.toContain('var pendingCount');
	plugin.available.mockReturnValue(false);
	expect(await readVaultPendingCount()).toBeUndefined();
	plugin.available.mockReturnValue(true);
	plugin.pendingCount.mockResolvedValueOnce({});
	expect(await readVaultPendingCount()).toBeUndefined();
	plugin.pendingCount.mockRejectedValueOnce(new Error('unavailable'));
	expect(await readVaultPendingCount()).toBeUndefined();
	for (const count of [-1, 1.5, Infinity, undefined, '0']) {
		plugin.pendingCount.mockResolvedValueOnce({ count });
		expect(await readVaultPendingCount()).toBeUndefined();
	}
});
test('the device can confirm zero or a positive count', async () => {
	plugin.available.mockReturnValue(true);
	for (const count of [0, 2]) {
		plugin.pendingCount.mockResolvedValueOnce({ count });
		expect(await readVaultPendingCount()).toBe(count);
	}
});
