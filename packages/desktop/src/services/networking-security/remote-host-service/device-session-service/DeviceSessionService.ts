// @harness-uid u_jfnzmu243b
import type { DeviceSessionOptions } from './DeviceSessionService.types';
import { WireSessionService } from '../../../../../../remote/src/index';
import { remoteFailureText } from './remoteFailureText';
import { ClientProjectsService } from './ClientProjectsService';
import { DeviceOperationsService } from './device-operations-service/DeviceOperationsService';

function hostOf(host: { id: string; name: string }, locked: boolean | undefined) {
	const known = locked === undefined ? {} : { locked };
	return { ...host, platform: process.platform, ...known };
}

/**
 * Everything one approved phone has on this computer: its own project sessions, its runs, its
 * events and its remembered answers. It outlives the phone's connections and ends on revocation.
 */
function createDeviceSessionWiring(
	options: DeviceSessionOptions,
	signal: AbortSignal,
	emit: (event: unknown) => void
) {
	const { host, device, grant, epoch, locked, ...rest } = options;
	const {
		home,
		homeChat,
		personalTasks,
		homeDocument,
		homeReads,
		trackerPull,
		trackerPush,
		...shared
	} = rest;
	const projects = new ClientProjectsService({ ...shared, emit });
	const operations = new DeviceOperationsService({
		projects,
		providers: shared.providers,
		arbiter: shared.arbiter,
		grant,
		home,
		homeChat,
		personalTasks,
		homeDocument,
		homeReads,
		trackerPull,
		trackerPush: trackerPush && ((input) => trackerPush(input, signal))
	});
	const wire = new WireSessionService({
		role: 'device',
		epoch,
		authority: true,
		methods: () => operations.methods(),
		describe: () => ({ host: hostOf(host, locked?.()), device, grant: grant() }),
		handle: (request) => operations.handle(request),
		explain: (error) => remoteFailureText(error, projects.roots)
	});
	return { projects, wire };
}

export class DeviceSessionService {
	readonly wire: WireSessionService;
	private readonly projects: ClientProjectsService;
	private readonly trackerLifetime = new AbortController();
	constructor(options: DeviceSessionOptions) {
		const wired = createDeviceSessionWiring(options, this.trackerLifetime.signal, (event) =>
			this.wire.emit('run', event as never)
		);
		this.projects = wired.projects;
		this.wire = wired.wire;
	}
	/** The phone's runs are cancelled, and no answer or event reaches it any more. */
	end(): void {
		this.trackerLifetime.abort();
		this.wire.end();
		this.projects.end();
	}
}

export type { DeviceSessionOptions } from './DeviceSessionService.types';
