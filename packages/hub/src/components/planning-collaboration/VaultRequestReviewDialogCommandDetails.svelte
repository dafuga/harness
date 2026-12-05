<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pgouyooutu -->
<script module lang="ts">
	export const example = {
		label: 'Command details',
		lines: ['git', 'push', 'origin', 'design/j8xn9q-missing-screens'],
		directoryLabel: 'Directory',
		directory: '/home/harness/projects/harness',
		uidLabel: 'Linux UID',
		uid: '1001',
		expanded: true
	};
</script>

<script lang="ts">
	import CommandLineList from '../shared-primitives/CommandLineList.svelte';
	import LabelValuePair from '../shared-primitives/LabelValuePair.svelte';

	let {
		label,
		lines,
		directoryLabel,
		directory,
		uidLabel,
		uid,
		expanded,
		ontoggle
	}: {
		label: string;
		lines: string[];
		directoryLabel: string;
		directory: string;
		uidLabel: string;
		uid: string;
		expanded: boolean;
		ontoggle?: () => void;
	} = $props();
</script>

<hx-section data-harness-component="vault-request-review-dialog-command-details" class="vrcd">
	<hx-button
		type="button"
		class="disc"
		aria-expanded={expanded ? 'true' : 'false'}
		onclick={() => ontoggle?.()}
	>
		<hx-svg class="disc-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path
				d="M6 9l6 6 6-6"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			></hx-svg-path></hx-svg
		>
		<hx-span class="disc-label">{label}</hx-span>
	</hx-button>
	{#if expanded}
		<hx-div class="cmd">
			<CommandLineList {lines} />
			<hx-div class="r">
				<hx-div class="dir">
					<LabelValuePair label={directoryLabel} value={directory} />
				</hx-div>
				<hx-div class="uid">
					<LabelValuePair label={uidLabel} value={uid} />
				</hx-div>
			</hx-div>
		</hx-div>
	{/if}
</hx-section>

<style>
	.vrcd {
		box-sizing: border-box;
		width: 630px;
		max-width: 100%;
		margin: 0;
		padding: 0;
	}

	.disc {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		width: 100%;
		height: 39px;
		margin: var(--hx-space-12) 0 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 17px;
		text-align: left;
		cursor: pointer;
	}

	.disc-icon {
		flex: none;
		width: 16px;
		height: 16px;
	}

	.disc-label {
		display: block;
		white-space: nowrap;
	}

	.cmd {
		box-sizing: border-box;
		width: 100%;
		margin: var(--hx-space-8) 0 0;
		padding: var(--hx-space-12);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
	}

	.r {
		display: flex;
		gap: var(--hx-space-24);
		margin-top: var(--hx-space-10);
		padding-top: var(--hx-space-10);
		border-top: 1px solid var(--hx-color-surface-card-line);
	}

	/* The design stacks each label and value tighter than the shared pair's line boxes. */
	.r :global(.lvp-label) {
		height: 15px;
		line-height: 15px;
	}

	.r :global(.lvp-value) {
		height: 16px;
		margin-top: 1px;
		line-height: 16px;
	}

	/* The design sets the directory path in 13px bold code type. */
	.dir :global(.lvp-value) {
		font-family: var(--hx-font-family-code);
		font-size: 13px;
	}

	@media (max-width: 600px) {
		.vrcd {
			padding: 0 var(--hx-space-32);
		}

		.disc {
			height: 44px;
		}

		.cmd {
			margin-top: var(--hx-space-4);
			padding: var(--hx-space-10) var(--hx-space-12);
		}

		.r {
			flex-direction: column;
			gap: 0;
		}

		.uid {
			margin-top: var(--hx-space-20);
		}

		/* Phone artboard sets Linux UID and its value on one line. */
		.uid :global(.lvp) {
			display: flex;
			align-items: baseline;
			justify-content: space-between;
		}

		.uid :global(.lvp-value) {
			margin-top: 0;
		}
	}
</style>
