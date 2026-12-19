<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	type ButtonItem =
		| string
		| {
				label?: string;
				title?: string;
				text?: string;
				name?: string;
				ariaLabel?: string;
				disabled?: boolean;
		  };

	type Props = {
		title: string;
		quietLine?: string;
		dotColor?: string;
		buttons?: ButtonItem[];
		open: (trigger: HTMLElement) => void;
		buttonTapped?: (button: ButtonItem, index: number) => void;
	};

	let {
		title,
		quietLine = '',
		dotColor = '#6b7280',
		buttons = [],
		open,
		buttonTapped
	}: Props = $props();

	const buttonList = $derived((Array.isArray(buttons) ? buttons : []).filter(Boolean).slice(0, 2));

	function buttonLabel(button: ButtonItem): string {
		if (typeof button === 'string') return button;
		return button.label ?? button.title ?? button.text ?? button.name ?? 'Action';
	}

	function buttonDisabled(button: ButtonItem): boolean {
		return typeof button === 'string' ? false : Boolean(button.disabled);
	}

	function buttonAriaLabel(button: ButtonItem): string | undefined {
		return typeof button === 'string' ? undefined : button.ariaLabel;
	}
</script>

<hx-div data-part="ListRow" class="row">
	<hx-span
		data-field="dotColor"
		class="dot"
		style="background-color: {dotColor};"
		aria-hidden="true"
	></hx-span>
	<hx-button
		type="button"
		data-action="open"
		class="main"
		onclick={(event) => open(event.currentTarget)}
	>
		<hx-span class="main-text">
			<hx-span data-field="title" class="title">{title}</hx-span>
			{#if quietLine}
				<hx-span data-field="quietLine" class="quiet">{quietLine}</hx-span>
			{/if}
		</hx-span>
	</hx-button>
	<hx-div data-field="buttons" class="actions">
		{#each buttonList as button, index (index)}
			<hx-button
				type="button"
				data-action="buttonTapped"
				class="action"
				aria-label={buttonAriaLabel(button)}
				onclick={() => buttonTapped?.(button, index)}
				disabled={!buttonTapped || buttonDisabled(button)}>{buttonLabel(button)}</hx-button
			>
		{/each}
	</hx-div>
</hx-div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		box-sizing: border-box;
		width: 100%;
		min-height: 44px;
		padding: 13px 0;
		color: inherit;
		font: inherit;
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		flex: 0 0 auto;
	}
	.main {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		align-items: center;
		padding: 0;
		margin: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.main-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.title {
		font-size: 15px;
		line-height: 1.35;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.quiet {
		font-size: 13px;
		line-height: 1.4;
		font-weight: 400;
		opacity: 0.72;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-left: auto;
	}
	.action {
		padding: 6px 12px;
		border: 1px solid currentColor;
		border-radius: 9px;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 13px;
		line-height: 1.2;
		cursor: pointer;
	}
	.action:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.main:focus-visible,
	.action:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 2px;
	}
</style>
