import {
	browserShownStates,
	type RemoteBrowserState,
	type RemoteBrowserStatus,
	type RemoteBrowserView
} from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig
} from '../PrivateBrowserStreamService.types';
import type { PageControl } from './PageControl';

/** What this one connection may know. Someone else's control is only ever `busy`. */
export function streamState(
	{ gate, session }: PrivateBrowserStreamConfig,
	control: PageControl,
	at: PrivateBrowserHolder
): RemoteBrowserState {
	const phase = session.phase();
	if (control.reopening) return 'preparing';
	if (phase !== 'open') return phase;
	switch (gate.status()) {
		case 'ready':
			return 'watching';
		case 'draining':
			return at.taking ? 'taking-control' : 'busy';
		case 'private':
			return control.has(at) ? 'controlling' : 'busy';
		case 'disposing':
			return 'checking';
		default:
			return 'held';
	}
}

/** What someone typed and left behind is shown to their own device only, until another takes control. */
function isShown(
	state: RemoteBrowserState,
	control: PageControl,
	at: PrivateBrowserHolder
): boolean {
	if (state === 'held') return control.left(at);
	if (state === 'taking-control') return !at.blind;
	return browserShownStates.includes(state);
}

type Page = Awaited<ReturnType<PrivateBrowserStreamConfig['view']['status']>>;

/** Only for the connection in control: its time, and where the cursor is. */
function leaseStatus(
	{ gate }: PrivateBrowserStreamConfig,
	at: PrivateBrowserHolder,
	page?: Page
): Partial<RemoteBrowserStatus> {
	const { lease: id } = at;
	const lease = id === undefined ? undefined : gate.lease(id, at.holder);
	if (id === undefined || !lease) return {};
	const field = page?.field;
	return { reloadable: true, lease: { id, ...lease, ...(field && { field }) } };
}

export async function streamStatus(
	config: PrivateBrowserStreamConfig,
	control: PageControl,
	at: PrivateBrowserHolder
): Promise<RemoteBrowserStatus> {
	const { view, session } = config;
	const shown = isShown(streamState(config, control, at), control, at);
	const page = shown ? await view.status().catch(() => undefined) : undefined;
	// Asked again: another person may have taken control while the page answered.
	const state = streamState(config, control, at);
	const status = { state, address: page && isShown(state, control, at) ? page.address : '' };
	if (state === 'watching' && session.need()) return { ...status, need: true };
	if (state === 'held') return { ...status, held: control.held };
	return state === 'controlling' ? { ...status, ...leaseStatus(config, at, page) } : status;
}

/** The newest picture, unless someone took control since it was asked for. */
export async function streamView(
	config: PrivateBrowserStreamConfig,
	control: PageControl,
	at: PrivateBrowserHolder,
	after: number
): Promise<RemoteBrowserView> {
	const { turn } = control;
	const shown = () => isShown(streamState(config, control, at), control, at);
	const frame = shown() ? await config.view.frame(after).catch(() => null) : null;
	const status = await streamStatus(config, control, at);
	return { status, frame: turn === control.turn && shown() ? frame : null };
}
