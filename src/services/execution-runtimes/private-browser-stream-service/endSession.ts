import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig
} from '../PrivateBrowserStreamService.types';
import type { PageControl } from './PageControl';

/** Nobody can end the session under someone who is taking over, working, or being checked. */
function mayEnd(
	{ gate }: PrivateBrowserStreamConfig,
	control: PageControl,
	at: PrivateBrowserHolder
): boolean {
	if (control.reopening || control.ending) return false;
	switch (gate.status()) {
		case 'draining':
			return at.taking;
		case 'private':
			return control.has(at);
		case 'disposing':
			return control.owner?.holder === at.holder;
		default:
			return true;
	}
}

/** Whether the last state was saved, or undefined when this connection may not end the session now. */
export async function endSession(
	config: PrivateBrowserStreamConfig,
	control: PageControl,
	at: PrivateBrowserHolder
): Promise<boolean | undefined> {
	if (!mayEnd(config, control, at)) return undefined;
	control.ending = true;
	try {
		const saved = await config.session.end();
		at.lease = undefined;
		return saved;
	} finally {
		control.ending = false;
	}
}
