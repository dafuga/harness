// @harness-uid u_xwjzygysjm
import { randomUUID } from 'node:crypto';
import type {
	PlatformAdapter,
	PlatformAuditDetail,
	PlatformEventHandler,
	PlatformIdentity,
	PlatformMessage,
	PlatformSendResult
} from '../../core/agents-providers/platformAdapter.types';
import type { TelegramAdapterConfig } from './TelegramAdapter.types';
import { TelegramAdapterError } from './telegram-adapter/TelegramAdapterError';
import {
	telegramAudit,
	telegramBinding,
	telegramBot,
	telegramEvent,
	telegramPosted,
	telegramReplyBody,
	telegramUpdates
} from './telegram-adapter/telegramWire';

export class TelegramAdapter implements PlatformAdapter {
	private readonly binding;
	private readonly channels: ReadonlySet<string>;
	private listening = false;

	constructor(private readonly config: TelegramAdapterConfig) {
		this.binding = telegramBinding.parse(config);
		this.channels = new Set(this.binding.channels);
	}

	async identity(signal: AbortSignal = AbortSignal.timeout(5000)): Promise<PlatformIdentity> {
		const parsed = telegramBot.safeParse(await this.config.transport.call('getMe', {}, signal));
		const { installationId, botId, botUsername } = this.binding;
		if (
			!parsed.success ||
			String(parsed.data.id) !== botId ||
			parsed.data.username.toLowerCase() !== botUsername.toLowerCase()
		)
			throw new TelegramAdapterError('Telegram bot identity mismatch');
		return { workspaceId: installationId, botId, botUserId: botId };
	}

	async send(message: PlatformMessage): Promise<PlatformSendResult> {
		const requestId = randomUUID();
		const channelId = message.channelId;
		try {
			await this.audit({ kind: 'send-attempt', requestId, channelId });
		} catch {
			return { status: 'refused', code: 'audit-unavailable', requestId, auditRecorded: false };
		}
		const result = await this.sendBound(message, requestId);
		try {
			await this.audit({ kind: 'send-result', result });
			return result;
		} catch {
			return { ...result, auditRecorded: false };
		}
	}

	async subscribe(handler: PlatformEventHandler, signal: AbortSignal): Promise<void> {
		if (signal.aborted) return;
		if (this.listening) throw new TelegramAdapterError('Telegram subscription is already running');
		this.listening = true;
		try {
			await this.identity(signal);
			await this.poll(handler, signal);
		} catch {
			if (!signal.aborted) throw new TelegramAdapterError('Telegram subscription unavailable');
		} finally {
			this.listening = false;
		}
	}

	private async poll(handler: PlatformEventHandler, signal: AbortSignal): Promise<void> {
		let offset = 0;
		while (!signal.aborted) {
			const request = { offset, timeout: 25, allowed_updates: ['message'] };
			const updates = telegramUpdates.parse(
				await this.config.transport.call('getUpdates', request, signal)
			);
			for (const update of updates.sort((a, b) => a.update_id - b.update_id)) {
				if (signal.aborted) return;
				if (update.update_id < offset) continue;
				const event = telegramEvent(update, this.binding);
				if (event && this.channels.has(event.channelId)) {
					const metadata = { eventId: event.id, channelId: event.channelId };
					await this.audit({ kind: 'receive-attempt', ...metadata });
					await handler(event, signal);
					await this.audit({ kind: 'receive-accepted', ...metadata });
				}
				offset = update.update_id + 1;
			}
		}
	}

	private async sendBound(
		message: PlatformMessage,
		requestId: string
	): Promise<PlatformSendResult> {
		const body = telegramReplyBody(message);
		const { channelId } = message;
		if (!body) return refused(requestId, 'invalid-message');
		if (!this.channels.has(channelId)) return refused(requestId, 'denied');
		return this.post(channelId, body, requestId);
	}

	private async post(
		channelId: string,
		body: Record<string, unknown>,
		requestId: string
	): Promise<PlatformSendResult> {
		const base = { requestId, auditRecorded: true };
		try {
			await this.identity();
		} catch {
			return { ...base, status: 'refused', code: 'identity-mismatch' };
		}
		try {
			const response = await this.config.transport.call(
				'sendMessage',
				body,
				AbortSignal.timeout(10000)
			);
			const parsed = telegramPosted.safeParse(response);
			if (parsed.success && String(parsed.data.chat.id) === channelId)
				return {
					...base,
					status: 'sent',
					receipt: { channelId, messageId: String(parsed.data.message_id) }
				};
		} catch {
			// An interrupted response does not establish whether the provider accepted the post.
		}
		return { ...base, status: 'unknown', code: 'delivery-unknown' };
	}

	private audit(detail: PlatformAuditDetail): Promise<void> {
		return telegramAudit(this.binding, detail, this.config.audit);
	}
}

function refused(requestId: string, code: 'denied' | 'invalid-message'): PlatformSendResult {
	return { status: 'refused', code, requestId, auditRecorded: true };
}

export type { TelegramAdapterConfig, TelegramTransport } from './TelegramAdapter.types';
