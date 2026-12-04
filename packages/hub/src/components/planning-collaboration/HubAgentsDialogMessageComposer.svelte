<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		recipient: 'Chief of Staff',
		placeholder: 'Message Chief of Staff...',
		sendLabel: 'Send'
	};
</script>

<script lang="ts">
	import MessageTextField from '../shared-primitives/MessageTextField.svelte';
	import RecipientListbox from '../shared-primitives/RecipientListbox.svelte';
	import SendIconButton from '../shared-primitives/SendIconButton.svelte';

	let {
		recipient,
		placeholder,
		sendLabel
	}: { recipient: string; placeholder: string; sendLabel: string } = $props();
</script>

<hx-section class="composer-bar" data-harness-component="hub-agents-dialog-message-composer">
	<hx-div class="composer-box">
		<hx-div class="composer-recipient">
			<RecipientListbox label={recipient} />
		</hx-div>
		<hx-div class="composer-field">
			<MessageTextField label={placeholder} {placeholder} />
		</hx-div>
		<hx-div class="composer-send">
			<SendIconButton label={sendLabel} />
		</hx-div>
	</hx-div>
</hx-section>

<style>
	.composer-bar {
		box-sizing: border-box;
		display: block;
		width: 758px;
		max-width: 100%;
		margin: 0;
		padding: 14px 24px 18px 24px;
		border: 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.composer-box {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		height: 50px;
		padding: 0 6px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 12px;
		background: var(--hx-color-surface-card);
	}

	.composer-recipient {
		flex: 0 0 auto;
		display: flex;
	}

	.composer-field {
		flex: 1 1 auto;
		min-width: 0;
	}

	.composer-field :global(.message-text-field) {
		min-width: 0;
		width: 100%;
		font-size: 14px;
	}

	.composer-send {
		flex: 0 0 auto;
		display: flex;
	}

	/* The design draws the arrow in the on-accent token on the gold fill; the shared button defaults to the dark text colour. */
	.composer-send :global(.send-icon-button) {
		color: var(--hx-color-on-accent);
	}

	/* Phone widths follow the phone artboard: the recipient sits above the field, and the field sits beside the send button. */
	@media (max-width: 600px) {
		.composer-bar {
			padding: 12px 16px 16px 16px;
		}

		.composer-box {
			flex-wrap: wrap;
			height: auto;
			min-height: 50px;
			padding: 6px 4px 6px 11px;
			row-gap: 6px;
			background: var(--hx-color-option);
		}

		.composer-recipient {
			flex-basis: 100%;
		}

		.composer-field :global(.message-text-field) {
			height: 42px;
		}

		/* The phone artboard draws the placeholder at full opacity; the desktop artboard uses the shared secondary opacity. */
		.composer-field :global(.message-text-field::placeholder) {
			opacity: 1;
		}

		.composer-send :global(.send-icon-button) {
			width: 44px;
			height: 44px;
		}
	}
</style>
