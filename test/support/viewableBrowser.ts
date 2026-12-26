import { duplexPair, type Duplex } from 'node:stream';
import type { ViewableBrowserContainer } from '../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';
import type { PrivateBrowserKind } from '../../src/services/execution-runtimes/PrivateBrowserSwitchService.types';
import { protectedProfileContainer } from './protectedProfileContainer';

export const picture = 'c3ludGhldGljLXBpY3R1cmU=';

/**
 * The image's real profile keeper, with a synthetic page behind the driver's line protocol.
 * `reopen` is how many switches one iPhone approval covers.
 */
export function viewableBrowser(root: string, broker: string, reopen = 0) {
	const keeper = protectedProfileContainer(root, broker, 'harness-browser-fixture', reopen);
	const page = 'a'.repeat(16);
	const state = { kind: 'light' as PrivateBrowserKind, address: 'shop.example/pay', failed: false };
	const reached: string[] = [];
	const note = (step: string) => {
		reached.push(step);
		return null;
	};
	const answer = (question: Record<string, never>) => {
		switch (question.ask as string) {
			case 'frame':
				return { page, sequence: 5, width: 1280, height: 800, data: picture };
			case 'status':
				return { address: state.address, failed: state.failed, field: null };
			case 'size':
				return note(`${question.width}x${question.height}`);
			default:
				return note((question.events as { type: string }[])[0].type);
		}
	};
	const serve = async (line: string, driver: Duplex) => {
		if (!(await keeper.container.running())) return driver.destroy();
		return driver.write(JSON.stringify({ ok: answer(JSON.parse(line)) }) + '\n');
	};
	const container: ViewableBrowserContainer = {
		...keeper.container,
		start: async (approver, kind = 'light') => {
			state.kind = kind;
			reached.push(`started ${kind}`);
			await keeper.container.start(approver);
		},
		browser: async () => state.kind,
		view: () => {
			const [executor, driver] = duplexPair();
			driver.on('data', (line: Buffer) => void serve(line.toString(), driver));
			return executor;
		},
		reopen: async () => {
			reached.push('reopened');
			return (state.kind = state.kind === 'light' ? 'full' : 'light');
		}
	};
	return { ...keeper, container, state, reached, page };
}
