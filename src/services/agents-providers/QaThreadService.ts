// @harness-uid u_kg5hqa3yza
import type {
	QaLabelEvent,
	QaThreadOutcome,
	QaThreadPorts
} from '../../core/agents-providers/qaThread.types';
import type { QaLedgerRepository } from '../../repositories/agents-providers/QaLedgerRepository';
import type { QaEligibilityService } from './QaEligibilityService';
import { qaParentText, qaStepsText } from './qa-thread-service/qaThreadText';

/** Label applied -> eligibility gate -> runbook -> recording -> ONE Slack thread, once per event. */
export class QaThreadService {
	private readonly pending = new Map<number, Promise<QaThreadOutcome>>();

	constructor(
		private readonly eligibility: QaEligibilityService,
		private readonly ledger: QaLedgerRepository,
		private readonly ports: QaThreadPorts,
		private readonly environment: { stagingUrl: string; stagingBranch: string }
	) {}

	async handleLabel(event: QaLabelEvent): Promise<QaThreadOutcome> {
		const previous = this.pending.get(event.issue);
		const work = (previous?.catch(() => undefined) ?? Promise.resolve()).then(() =>
			this.processLabel(event)
		);
		this.pending.set(event.issue, work);
		try {
			return await work;
		} finally {
			if (this.pending.get(event.issue) === work) this.pending.delete(event.issue);
		}
	}

	private async processLabel(event: QaLabelEvent): Promise<QaThreadOutcome> {
		const verdict = await this.eligibility.evaluate(event.issue);
		if (!verdict.eligible) return { status: 'skipped', reason: verdict.reason };
		if (await this.ledger.hasThreadOrReservation(event.eventId, event.issue))
			return { status: 'skipped', reason: 'duplicate' };
		const { task } = verdict;
		const steps = await this.ports.writeSteps(task);
		if (steps.length === 0) return { status: 'skipped', reason: 'no-runbook-steps' };
		const videoPath = await this.ports.record(task, steps);
		if ((await this.ledger.reserve(event.eventId, event.issue)) === 'duplicate')
			return { status: 'skipped', reason: 'duplicate' };
		try {
			const parent = qaParentText(
				task,
				this.environment.stagingUrl,
				this.environment.stagingBranch
			);
			const posted = await this.ports.post({ parent, steps: qaStepsText(steps), videoPath });
			await this.ledger.recordPost(event.eventId, event.issue, posted.channelId, posted.parentTs);
			await this.ports
				.linkBack(task, `slack:${posted.channelId}/${posted.parentTs}`)
				.catch(() => undefined);
			return { status: 'posted', ...posted };
		} catch {
			return { status: 'unknown', reason: 'post-failed-after-reservation' };
		}
	}
}
