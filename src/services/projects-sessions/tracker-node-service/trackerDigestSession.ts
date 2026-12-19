// @harness-uid u_gvqtr5mdwv
import { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type {
	TrackerDeliveryRequest,
	TrackerDeliveryResult
} from '../TrackerNotificationService.types';
import type { TrackerNodeSessionTarget } from './trackerNodeConfig.types';
import type { DigestSessionItem, DigestSessionPayload } from './trackerDigestSession.types';

/** Keep every tmux CoS wake-up compact (<=600 chars, no pasted note bodies). */
const messageLimit = 600;
const fieldLimit = 120;
const needsDanielCooldownMs = 2 * 60 * 60_000;
const waitingOnCosPattern = /\bwaiting on (?:the )?chief of staff\b|\bwaiting on cos\b/i;
const panes = new WatchdogPaneService();

/** Type one digest into a Claude Code or Codex tmux session, only while its composer is idle. */
export function trackerDigestSession(
	target: TrackerNodeSessionTarget,
	node: string,
	now: () => number = Date.now
) {
	const { cli, session, tmux: executable } = target;
	const lastAskSent = new Map<string, number>();
	return async (request: TrackerDeliveryRequest): Promise<TrackerDeliveryResult> => {
		const timestamp = now();
		const built = buildSessionMessage(request, lastAskSent, timestamp);
		if (!built) return { status: 'sent' };
		const tmux = new TrackerTmuxAdapter({ executable, node });
		const signal = AbortSignal.timeout(20_000);
		const names = new RegExp(`^${session}$`);
		const found = await tmux.scan(signal, names);
		if (found.length !== 1 || panes.idlePrompt(found[0]) !== cli)
			return { status: 'rejected', error: 'Digest session is not idle', busy: true };
		const sent = await tmux.nudge({ pane: found[0], cli, message: built.message, names }, signal);
		if (!sent) return { status: 'rejected', error: 'Digest session did not accept the digest' };
		for (const key of built.askKeys) lastAskSent.set(key, timestamp);
		return { status: 'sent' };
	};
}

function buildSessionMessage(
	{ id, body }: TrackerDeliveryRequest,
	lastAskSent: ReadonlyMap<string, number>,
	now: number
): { message: string; askKeys: string[] } | undefined {
	const parsed = JSON.parse(body) as DigestSessionPayload;
	if ((parsed.event === 'hub_message' || parsed.event === 'watchdog_alert') && parsed.text) {
		return { message: oneLine(parsed.text).slice(0, messageLimit), askKeys: [] };
	}
	if (Array.isArray(parsed.items)) {
		return buildAttentionMessage(id, parsed, lastAskSent, now);
	}
	const lines = (parsed.text ?? 'Open the Tracker digest.')
		.split('\n')
		.filter((line) => !parsed.suggestion || line !== `Until the next digest: ${parsed.suggestion}`)
		.map(oneLine)
		.join(' | ');
	return { message: fitMessage(lines, parsed.suggestion, id), askKeys: [] };
}

function buildAttentionMessage(
	id: string,
	parsed: DigestSessionPayload,
	lastAskSent: ReadonlyMap<string, number>,
	now: number
): { message: string; askKeys: string[] } | undefined {
	const askKeys: string[] = [];
	const selected: DigestSessionItem[] = [];
	for (const item of parsed.items ?? []) {
		if (!wakesCos(item)) continue;
		const key = askCooldownKey(item);
		if (key) {
			const previous = lastAskSent.get(key);
			if (previous !== undefined && now - previous < needsDanielCooldownMs) continue;
			askKeys.push(key);
		}
		selected.push(item);
	}
	if (!selected.length) return undefined;
	const summary = selected.map(formatWakeItem).join(' | ');
	return { message: fitMessage(summary, parsed.suggestion, id), askKeys };
}

function wakesCos(item: DigestSessionItem): boolean {
	if (item.event === 'needs_daniel') return true;
	if (item.event === 'blocked')
		return Boolean(item.needs_daniel) || waitingOnCosPattern.test(item.reason ?? '');
	if (item.event === 'done') return item.waited_on === true;
	return false;
}

function askCooldownKey(item: DigestSessionItem): string | undefined {
	if (item.event !== 'needs_daniel' || item.reason === 'remind_at') return undefined;
	const itemId = item.item_id ?? item.id;
	return itemId ? `${itemId}|${item.first_noticed_at ?? item.at ?? ''}` : undefined;
}

function formatWakeItem(item: DigestSessionItem): string {
	const shortId = (item.item_id ?? item.id ?? '').slice(0, 6);
	const tag = shortId ? ` [${shortId}]` : '';
	const title = clip(item.title ?? '', 80);
	if (item.event === 'needs_daniel') {
		if (item.reason === 'remind_at') return `REMINDER${tag}: ${title}`;
		const question = item.question ? ` - ${clip(item.question, fieldLimit)}` : '';
		return `NEEDS DANIEL${tag}: ${title}${question}`;
	}
	if (item.event === 'blocked') {
		const reason = item.reason ? ` - ${clip(item.reason, fieldLimit)}` : '';
		return `BLOCKED${tag}: ${title}${reason}`;
	}
	return `DONE${tag}: ${title} (unblocks waiters)`;
}

function fitMessage(lines: string, suggestion: string | undefined, id: string): string {
	const head = 'Tracker digest (automated, not typed by Daniel): ';
	const tail = `${suggestion ? ` Until the next digest: ${oneLine(suggestion)}.` : ''} Reference ${id}.`;
	const cut = ' ... digest shortened; run tracker digest --brief.';
	const room = messageLimit - head.length - tail.length;
	if (room <= cut.length) return oneLine(head + lines).slice(0, messageLimit);
	const shown = lines.length > room ? lines.slice(0, room - cut.length) + cut : lines;
	return oneLine(head + shown + tail).slice(0, messageLimit);
}

function clip(text: string, limit: number): string {
	const clean = oneLine(text);
	return clean.length > limit ? clean.slice(0, limit - 1) + '…' : clean;
}

function oneLine(text: string): string {
	return text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu, ' ').trim();
}
