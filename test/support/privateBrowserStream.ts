import type { PrivateBrowserLockReason } from '../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';
import { vi } from 'vitest';
import type {
	RemoteBrowserFrame,
	RemoteBrowserInputResult,
	RemoteBrowserStatus
} from '../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { PrivateBrowserGateService } from '../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserStreamService } from '../../src/services/execution-runtimes/PrivateBrowserStreamService';
import { PrivateBrowserSwitchService } from '../../src/services/execution-runtimes/PrivateBrowserSwitchService';
import type { PrivateBrowserView } from '../../src/services/execution-runtimes/PrivateBrowserStreamService.types';
import { releasedHold } from './releasedHold';

export const phoneSize = { width: 390, height: 700 };
export const read = async () => 'reviewed result';

/** Any answer of the stream, for reading what a test needs. */
export interface Answer extends Omit<RemoteBrowserStatus, 'lease'>, RemoteBrowserInputResult {
	status: RemoteBrowserStatus;
	lease: NonNullable<RemoteBrowserStatus['lease']>;
	frame: RemoteBrowserFrame;
}

/** A page that notes every size and input that reaches it. */
function syntheticPage(page: string[], state: { sequence: number }) {
	const open = { page: 'a'.repeat(16) };
	const frame = vi.fn(async (after: number): Promise<RemoteBrowserFrame | null> => {
		const { sequence } = state;
		return sequence > after
			? { page: open.page, sequence, width: 1280, height: 800, data: `picture-${sequence}` }
			: null;
	});
	const field = { secret: true, top: 0.2, bottom: 0.3 };
	const view = {
		frame,
		status: vi.fn(async () => ({ address: 'shop.example/pay', field })),
		size: vi.fn(
			async ({ width, height }: typeof phoneSize) => void page.push(`${width}x${height}`)
		),
		input: vi.fn(async (seen: string, event: { type: string }) => {
			if (seen !== open.page) return false;
			page.push(event.type);
			return true;
		})
	};
	return { open, view };
}

export interface StreamFixtureOptions {
	reopens?: number;
	silenceMs?: number;
	held?: boolean;
	/** Who may watch, instead of the two synthetic phones. */
	approved?: (deviceId: string) => boolean;
	/** A real page instead of the synthetic one. */
	view?: PrivateBrowserView;
}

/** The real gate, switch and stream around a synthetic page that notes what reaches it. */
export async function streamFixture(options: StreamFixtureOptions = {}) {
	let { reopens = 1 } = options;
	const page: string[] = [];
	const state = {
		phase: 'open' as 'approval' | 'open' | 'ended',
		closed: undefined as PrivateBrowserLockReason | undefined,
		need: false,
		sequence: 0
	};
	const approved = new Set(['phone-one', 'phone-two']);
	const { open, view } = syntheticPage(page, state);
	const verifyResult = vi.fn(async () => (page.push('checked'), true));
	const hold = releasedHold();
	if (options.held) hold.keep();
	const gate: PrivateBrowserGateService = new PrivateBrowserGateService(
		{ revokeInput: () => stream.release(), disposeForm: async () => undefined, verifyResult },
		hold
	);
	const reopen = vi.fn(async (): Promise<'full'> => (page.push('reopened'), 'full'));
	const switcher = new PrivateBrowserSwitchService({
		gate,
		approval: { takeReopen: () => reopens-- > 0 },
		reopen,
		record: () => undefined
	});
	const session = {
		phase: () => state.phase,
		need: () => state.need,
		closed: () => state.closed,
		renew: vi.fn(async () => void (state.phase = 'approval')),
		end: vi.fn(async () => ((state.phase = 'ended'), gate.close()))
	};
	const stream: PrivateBrowserStreamService = new PrivateBrowserStreamService({
		gate,
		view: options.view ?? view,
		switcher,
		session,
		approved: options.approved ?? ((id) => approved.has(id)),
		silenceMs: options.silenceMs
	});
	await gate.recover();
	const viewer = (deviceId = 'phone-one') => {
		const link = stream.connect(deviceId);
		const call = (method: string, input = {}) => link.call(method, input) as Promise<Answer>;
		const take = () => call('browserControl', { action: 'take', size: phoneSize });
		return { ...link, call, take };
	};
	return { page, open, state, approved, view, verifyResult, gate, reopen, session, stream, viewer };
}
