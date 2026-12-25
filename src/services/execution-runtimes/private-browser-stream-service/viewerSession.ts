import { attachMethod } from '../../../../packages/remote/src/models/networking-security/Remote.types';
import type { RemoteAttachment } from '../../../../packages/remote/src/models/networking-security/Remote.types';
import { browserMethods } from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { WireSessionService } from '../../../../packages/remote/src/services/networking-security/wire-session-service/WireSessionService';
import type { WireLink } from '../../../../packages/remote/src/services/networking-security/wire-session-service/WireSessionService';
import type { PrivateBrowserStreamService } from '../PrivateBrowserStreamService';

/**
 * One device's sealed connection to the stream. Each connection gets its own session, so nothing is
 * remembered for a later one. Pictures are answers to a request, never events, which are replayed.
 */
export function viewerSession(
	stream: PrivateBrowserStreamService,
	names: { host: RemoteAttachment['host']; device: NonNullable<RemoteAttachment['device']> },
	send: (text: string) => void,
	violation: () => void
): WireLink & { ended: Promise<void> } {
	const viewer = stream.connect(names.device.id);
	const session = new WireSessionService({
		role: 'device',
		methods: () => [attachMethod, ...browserMethods],
		describe: () => ({ ...names, grant: { projects: [], agents: false } }),
		handle: ({ method, input }) => viewer.call(method, input)
	});
	const link = session.connect(send, violation);
	const ended = Promise.withResolvers<void>();
	return {
		receive: (text) => link.receive(text),
		close: () => {
			link.close();
			session.end();
			ended.resolve(viewer.close());
		},
		ended: ended.promise
	};
}
