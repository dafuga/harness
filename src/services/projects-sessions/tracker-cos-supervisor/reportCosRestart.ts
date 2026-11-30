// @harness-uid u_axhcanhoes
import { hostname } from 'node:os';
import { cosHostCommand } from '../../../adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import type { CosSupervisorOptions, CosTickReport } from '../TrackerCosSupervisorService.types';

/** Leave the evidence on the Tracker. A Tracker that is down never undoes a restart. */
export async function reportCosRestart(
	options: CosSupervisorOptions,
	{ outcome, previous, alert }: { outcome: CosTickReport; previous?: string; alert: boolean },
	signal: AbortSignal
): Promise<void> {
	const { item, tracker } = options;
	if (!item) return;
	const record = async (verb: 'note' | 'alert', message: string) => {
		const result = await cosHostCommand(options, [tracker, verb, item, message], signal).catch(
			() => undefined
		);
		if (result?.code !== 0) console.error(`cos-supervisor: tracker ${verb} was not delivered`);
	};
	await record('note', restartNote(options, outcome, previous));
	if (alert)
		await record(
			'alert',
			`Chief of Staff keeps ending on ${hostname()}: 3 automatic restarts in a row each ended within 10 minutes. Tracker keeps retrying with a longer wait; check tmux ${options.session} and the supervisor log.`
		);
}

function restartNote(
	{ name, session }: CosSupervisorOptions,
	{ status, mode, sessionId }: CosTickReport,
	previous?: string
) {
	const place = `${name} (tmux ${session} on ${hostname()})`;
	if (status === 'failed')
		return `Tracker tried to restart ${place} after it ended, but the new session did not stay running. It will try again.`;
	if (mode === 'resume')
		return `Tracker restarted ${place} after it ended: resumed conversation ${sessionId}.`;
	const lost = previous ? ` Conversation ${previous} could not be resumed.` : '';
	return `Tracker restarted ${place} after it ended: fresh session ${sessionId} from HANDOFF.md.${lost}`;
}
