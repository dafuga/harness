// @harness-uid u_qzwl26rv7d
import type { RemoteAccountComputer } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import { homeReadVersion } from '../../../../remote/src/models/networking-security/RemoteValues';
import { RemoteFailure } from '../../../../remote/src/index';
import type { BrowserApi } from '../../utils/browserApi';
import { browserDeviceKeys } from '../../utils/networking-security/browserDeviceKeys';
import { BrowserComputerService } from './BrowserComputerService';
import type {
	ComputerAnswer,
	ComputerAnswers,
	Connect,
	LinkedRequest
} from './LinkedReadsService.types';

const hosts = '/api/remote/hosts';
const readMs = 15_000;
const parallel = 6;
/** Why there is no data, most useful first, when no computer had any. */
const reasons = ['update-app', 'update-page', 'tracker-unreadable'] as const;

export function within<T>(work: Promise<T>, ms: number): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new RemoteFailure('deadline')), ms);
		work.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

/** The code a computer or the connection gave; null for any other error. */
export function failureCode(cause: Error): string | null {
	return cause instanceof RemoteFailure ? cause.code : null;
}

/** A Mac app without the request, or one that no longer takes this version of it. */
export function unsupported(cause: Error): boolean {
	return ['unknown-method', 'method-denied'].includes(failureCode(cause) ?? '');
}

const isNewer = (value: unknown) =>
	Number((value as { version?: unknown } | null)?.version) > homeReadVersion;

/**
 * The online computers linked to the account and one kept, end-to-end encrypted connection to
 * each. A request goes to all of them; what each answers is checked before it is passed on.
 */
export class LinkedComputersService {
	private readonly open = new Map<string, BrowserComputerService>();
	private readonly answered = new Set<string>();
	private closed = false;

	constructor(
		private readonly api: BrowserApi,
		private readonly actor: string,
		private readonly create: Connect = (hostId) =>
			new BrowserComputerService(this.api, () => browserDeviceKeys(this.actor, hostId))
	) {}

	/** Every ready answer with the number of linked computers, or the one reason there is none. */
	async read<T>(request: LinkedRequest<T>): Promise<ComputerAnswers<T>> {
		const listed = await this.computers();
		if (!Array.isArray(listed)) return listed;
		if (!listed.length) return { state: 'none-linked' };
		const online = listed.filter((computer) => computer.online).slice(0, parallel);
		const answers = await Promise.all(online.map(({ hostId }) => this.ask(hostId, request)));
		const ready = answers.filter((answer) => answer.kind === 'ready');
		if (ready.length) return { state: 'ready', linked: listed.length, answers: ready };
		const reason = reasons.find((kind) => answers.some((answer) => answer.kind === kind));
		return { state: reason ?? 'no-answer' };
	}

	/** The computers that answered a read on the connection they still have. */
	connected(): [string, BrowserComputerService][] {
		return [...this.open].filter(([hostId]) => this.answered.has(hostId));
	}

	drop(hostId: string, link: BrowserComputerService): void {
		link.close();
		if (this.open.get(hostId) !== link) return;
		this.open.delete(hostId);
		this.answered.delete(hostId);
	}

	close(): void {
		this.closed = true;
		for (const link of this.open.values()) link.close();
		this.open.clear();
		this.answered.clear();
	}

	private async computers() {
		try {
			const query = { linked: '1' };
			return (await this.api.get<{ computers: RemoteAccountComputer[] }>(hosts, query)).computers;
		} catch (error) {
			const disabled = (error as { code?: string }).code === 'remote-disabled';
			return { state: disabled ? 'not-connected' : 'list-unreadable' } as const;
		}
	}

	private async ask<T>(
		hostId: string,
		{ method, parse, fields }: LinkedRequest<T>
	): Promise<ComputerAnswer<T>> {
		if (this.closed) return { kind: 'no-answer' };
		const link = this.open.get(hostId) ?? this.create(hostId);
		this.open.set(hostId, link);
		const lost = () => this.drop(hostId, link);
		try {
			const input = { version: homeReadVersion, ...fields };
			const answer = await within(link.request(hostId, method, input, lost), readMs);
			if (this.closed) return { kind: 'no-answer' };
			if (isNewer(answer)) return { kind: 'update-page' };
			const value = parse(answer);
			if (value === null) return { kind: 'tracker-unreadable' };
			if (this.open.get(hostId) === link) this.answered.add(hostId);
			return { kind: 'ready', hostId, value, link };
		} catch (cause) {
			if (unsupported(cause as Error)) return { kind: 'update-app' };
			lost();
			return { kind: 'no-answer' };
		}
	}
}
