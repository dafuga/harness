// @harness-uid u_gvqtr5mdwv
import { z } from 'zod';
import { TrackerGmailWatchAdapter } from '../../../adapters/projects-sessions/TrackerGmailWatchAdapter';
import { TrackerHostProcessError } from '../../../adapters/projects-sessions/tracker-host-process-adapter/TrackerHostProcessError';
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import type { TrackerNodeConfig } from './trackerNodeConfig.types';
import { readPrivateJson } from './trackerNodeConfig';

const accountLabel = z
	.string()
	.trim()
	.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const gmailWatchAccountBinding = z.strictObject({
	account: z.email(),
	label: accountLabel.optional(),
	tokenDriver: z.string().min(1)
});
const gmailWatchBindings = z.strictObject({
	accounts: z.array(gmailWatchAccountBinding).min(1)
});

function readWatchToken(path: string) {
	const executable = controlledTrackerExecutable(path);
	return async (signal: AbortSignal) => {
		const result = await runTrackerHostCommand(executable, [], signal, { maxBuffer: 8192 });
		if (result.code !== 0) throw new TrackerHostProcessError('Watch credential unavailable');
		return result.stdout.trim();
	};
}

function assertUniqueMailboxes(
	accounts: readonly z.infer<typeof gmailWatchAccountBinding>[]
): void {
	const emails = new Set<string>();
	const labels = new Set<string>();
	for (const binding of accounts) {
		const emailKey = binding.account.toLowerCase();
		if (emails.has(emailKey))
			throw new TypeError(`Duplicate Gmail watch account binding: ${binding.account}`);
		emails.add(emailKey);
		const labelKey = binding.label?.toLowerCase();
		if (!labelKey) continue;
		if (labels.has(labelKey))
			throw new TypeError(`Duplicate Gmail watch label binding: ${binding.label}`);
		labels.add(labelKey);
	}
	for (const labelKey of labels) {
		if (emails.has(labelKey))
			throw new TypeError(`Gmail watch label collides with an account email: ${labelKey}`);
	}
}

/** Resolves read-only Gmail watch adapters for every configured mailbox on an active Tracker hub. */
export function configuredGmailWatchAdapters(
	config: TrackerNodeConfig,
	bindingPath?: string,
	jobs = false
): TrackerGmailWatchAdapter[] {
	if ((!jobs && config.role !== 'hub') || config.hostEffects?.mode === 'held' || !bindingPath)
		return [];
	const parsed = gmailWatchBindings.parse(readPrivateJson(bindingPath));
	assertUniqueMailboxes(parsed.accounts);
	return parsed.accounts.map(
		({ account, label, tokenDriver }) =>
			new TrackerGmailWatchAdapter({
				account,
				label,
				readAccessToken: readWatchToken(tokenDriver)
			})
	);
}
