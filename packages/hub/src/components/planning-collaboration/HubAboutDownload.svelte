<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		eyebrow: 'DOWNLOAD',
		heading: 'Get Harness on your Mac',
		intro:
			'The desktop app opens your projects, runs loops with your coding agents and keeps shared projects in sync with this Hub.',
		macLabel: 'Mac app coming soon',
		iphoneStatus: 'iPhone app · Coming soon',
		closingNote: 'The Mac build is being prepared and will be posted here.'
	};
</script>

<script lang="ts">
	import CardFrame from '../shared-primitives/CardFrame.svelte';
	import ComingSoonButton from '../shared-primitives/ComingSoonButton.svelte';
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	let {
		eyebrow,
		heading,
		intro,
		macLabel,
		iphoneStatus,
		closingNote
	}: {
		eyebrow: string;
		heading: string;
		intro: string;
		macLabel: string;
		iphoneStatus: string;
		closingNote: string;
	} = $props();
</script>

<hx-section data-harness-component="hub-about-download">
	<hx-div class="download-box">
		<CardFrame>
			<hx-p class="download-eyebrow">{eyebrow}</hx-p>
			<hx-div class="download-heading">
				<SectionHeading label={heading} size="large" />
			</hx-div>
			<hx-p class="download-intro">{intro}</hx-p>
			<hx-div class="download-actions">
				<ComingSoonButton label={macLabel} />
				<hx-span class="download-chip">{iphoneStatus}</hx-span>
			</hx-div>
			<hx-p class="download-note">{closingNote}</hx-p>
		</CardFrame>
	</hx-div>
</hx-section>

<style>
	.download-box {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		margin: 0;
	}

	.download-box :global(.card-frame) {
		gap: 0;
		padding: 32px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.download-eyebrow {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		line-height: 22.4px;
		letter-spacing: 0.08em;
		color: var(--hx-color-chip-grey-text);
	}

	.download-heading {
		margin-top: 12px;
	}

	.download-box .download-heading :global(section[data-size='large'] h2) {
		height: 36px;
		font-size: 30px;
		font-weight: 700;
		line-height: 36px;
		letter-spacing: -0.3px;
	}

	.download-intro {
		margin: 12px 0 0;
		max-width: 560px;
		font-size: 14px;
		font-weight: 400;
		line-height: 22.4px;
		letter-spacing: normal;
		color: var(--hx-color-chip-grey-text);
	}

	.download-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 28px;
	}

	.download-chip {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		flex: none;
		height: 22px;
		padding: 0 9px;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 18px;
		letter-spacing: normal;
		white-space: nowrap;
	}

	.download-note {
		margin: 16px 0 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 22.4px;
		letter-spacing: normal;
		color: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.download-box :global(.card-frame) {
			padding: 14px 16px;
			border-radius: 16px;
		}

		.download-eyebrow {
			font-size: 11px;
			font-weight: 700;
			line-height: 14px;
		}

		.download-heading {
			margin-top: 8px;
		}

		.download-box .download-heading :global(section[data-size='large'] h2) {
			height: auto;
			font-size: 19px;
			font-weight: 800;
			line-height: 23.8px;
		}

		.download-intro {
			margin-top: 13px;
			margin-bottom: 14px;
			font-size: 13px;
			line-height: 18.2px;
		}

		/* On phones the status line and the chip stack below the Mac button. */
		.download-actions {
			display: contents;
		}

		.download-chip {
			order: 6;
			margin-top: 8px;
			align-self: flex-start;
			font-size: 11px;
			font-weight: 700;
			line-height: 11px;
		}

		.download-note {
			order: 5;
			margin-top: 22px;
			font-size: 12px;
			line-height: 17.4px;
		}
	}
</style>
