import { z } from 'zod';
import { homeReadVersion } from '../../../../../remote/src/models/networking-security/RemoteValues';
import {
	within,
	type LinkedComputersService
} from '../../../services/networking-security/LinkedComputersService';
import type { BrowserComputerService } from '../../../services/networking-security/BrowserComputerService';
type Computers = Pick<LinkedComputersService, 'connected' | 'drop'>;
export const ticket = z.object({ permit: z.string().uuid() });
const closed = ticket.extend({ status: z.literal('closed'), open: z.number().int().nonnegative() });
export type Action = 'done' | 'undo';
export type Result = { status: 'closed' | 'reopened' | 'uncertain' | 'refused'; open?: number };
export type Permit = { id: string; host: string; link: BrowserComputerService; permit: string };
export async function submit(
	{ computers, active }: { computers: Computers; active: () => boolean },
	permits: Partial<Record<Action, Permit>>,
	permission: Permit,
	action: Action
): Promise<Result> {
	const id = permission.id;
	const { host, link, permit } = permission;
	const connected = () =>
		active() && computers.connected().some(([key, current]) => key === host && link === current);
	if (!connected()) return { status: 'uncertain' };
	const input = { version: homeReadVersion, itemId: id, action, permit };
	try {
		const reply = await within(
			link.request(host, 'personalCompletion', input, () => computers.drop(host, link)),
			12000
		);
		if (!connected()) return { status: 'uncertain' };
		const status = (reply as { status?: unknown })?.status;
		if (status === 'refused' || (action === 'undo' && status === 'reopened')) return { status };
		const result = closed.safeParse(reply);
		if (action === 'done' && result.success) {
			permits.undo = { ...permission, permit: result.data.permit };
			return { status: 'closed', open: result.data.open };
		}
	} catch {
		/* The Mac may have committed before the reply was lost. */
	}
	return { status: 'uncertain' };
}
