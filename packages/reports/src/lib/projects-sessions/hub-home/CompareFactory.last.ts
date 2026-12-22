import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { HubScopeStore } from './hubScope.types';

const device = rememberOnDevice({ format: 'text' });
const key = (project: string, subject: string) =>
	'harness.hub.lastCompared.' + [project, subject].map(encodeURIComponent).join('/');

/** The version this person compared a subject with last, or null. */
export function readLastCompared(
	project: string,
	subject: string,
	store?: HubScopeStore
): string | null {
	const saved = device.read(() => store ?? localStorage, key(project, subject));
	return (saved as string | null) || null;
}

export function saveLastCompared(
	project: string,
	subject: string,
	version: string,
	store?: HubScopeStore
): boolean {
	return device.write(() => store ?? localStorage, key(project, subject), version);
}
