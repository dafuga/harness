import type { AccountDeviceInventory } from '../../models/accounts-access/HubAuth.types';
import type { RemoteAccountComputer } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import type { BrowserApi } from '../../utils/browserApi';
import type { SignedInDeviceRow } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';

const DEVICES_PATH = '/api/account/devices';
const HOSTS_PATH = '/api/remote/hosts';

/** @pure Formats a signed-in device timestamp without inventing relative guesses for invalid dates. */
export function formatDeviceLastSeen(lastSeenAt: string, current: boolean): string {
	if (current) return 'This browser';
	const time = Date.parse(lastSeenAt);
	if (!Number.isFinite(time)) return '';
	return `Last seen ${new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	}).format(new Date(time))}`;
}

/** @pure Projects GET /api/account/devices into SettingsPage SignedInDeviceRow entries. */
export function projectAccountDevices(inventory: AccountDeviceInventory): SignedInDeviceRow[] {
	return inventory.devices.map((device) => {
		const current = Boolean(inventory.currentDeviceId && device.id === inventory.currentDeviceId);
		return {
			id: device.id,
			name: device.name,
			lastSeenAt: formatDeviceLastSeen(device.lastSeenAt, current),
			current
		};
	});
}

/** Loads real signed-in devices from GET /api/account/devices. */
export async function loadSettingsDevices(api: BrowserApi): Promise<SignedInDeviceRow[]> {
	const inventory = await api.get<AccountDeviceInventory>(DEVICES_PATH);
	return projectAccountDevices(inventory);
}

/** Removes a signed-in device via POST /api/account/devices. */
export async function removeSettingsDevice(api: BrowserApi, id: string): Promise<void> {
	await api.send('POST', DEVICES_PATH, { id });
}

/** Loads real linked computer counts from GET /api/remote/hosts?linked=1. */
export async function loadSettingsComputers(
	api: BrowserApi
): Promise<{ total: number; online: number }> {
	try {
		const reply = await api.get<{ computers: RemoteAccountComputer[] }>(HOSTS_PATH, {
			linked: '1'
		});
		const total = reply.computers.length;
		const online = reply.computers.filter((computer) => computer.online).length;
		return { total, online };
	} catch (error) {
		if ((error as { code?: string }).code === 'remote-disabled') return { total: 0, online: 0 };
		throw error;
	}
}
