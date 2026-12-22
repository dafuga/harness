import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { DeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';

const device = rememberOnDevice({ format: 'text' });
const key = (project: string) => 'harness.hub.lastEnvironment.' + encodeURIComponent(project);

/** The app environment this person used last in a project, or null. */
export function readLastEnvironment(
	project: string,
	open: () => DeviceStore | null
): string | null {
	return (device.read(open, key(project)) as string | null) || null;
}

export function saveLastEnvironment(
	project: string,
	environment: string,
	open: () => DeviceStore | null
): boolean {
	return device.write(open, key(project), environment);
}
