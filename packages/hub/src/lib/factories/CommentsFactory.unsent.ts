import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { DeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';

export interface UnsentCommentPlace {
	account: string;
	project: string;
	target: string;
}

const device = rememberOnDevice({ format: 'text' });
const key = ({ account, project, target }: UnsentCommentPlace) =>
	'harness.hub.unsentComment.' + [account, project, target].map(encodeURIComponent).join('/');

/** Keeps comment text on this device; pass '' once it is shared. Never for secret input. */
export function keepUnsentComment(
	place: UnsentCommentPlace,
	text: string,
	open: () => DeviceStore | null
): boolean {
	return Boolean(place.account.trim()) && device.write(open, key(place), text);
}

export function readUnsentComment(
	place: UnsentCommentPlace,
	open: () => DeviceStore | null
): string {
	if (!place.account.trim()) return '';
	return (device.read(open, key(place)) as string | null) ?? '';
}
