import {
	WireSessionService,
	type RemoteAttachment,
	type WireLink
} from '../../../../packages/remote/src/index';
import { attachMethod } from '../../../../packages/remote/src/models/networking-security/Remote.types';
import { browserPairMethod } from '../../../../packages/remote/src/models/networking-security/RemoteBrowserValues';

/** The connection of a device nobody approved yet. It has no way to the stream. */
export function waitingSession(
	pair: (input: Record<string, unknown>) => Promise<unknown>,
	names: { host: RemoteAttachment['host']; device: NonNullable<RemoteAttachment['device']> },
	send: (text: string) => void,
	violation: () => void
): WireLink & { ended: Promise<void> } {
	const session = new WireSessionService({
		role: 'device',
		methods: () => [attachMethod, browserPairMethod],
		describe: () => ({ ...names, grant: { projects: [], agents: false } }),
		handle: ({ input }) => pair(input)
	});
	const link = session.connect(send, violation);
	return {
		receive: (text) => link.receive(text),
		close: () => {
			link.close();
			session.end();
		},
		ended: Promise.resolve()
	};
}
