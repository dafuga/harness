<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- Private to PhoneTabBar. Renders nothing: it styles the page bars by their class, through the bar's own custom properties. -->

<script lang="ts">
	let {}: Record<string, never> = $props();
</script>

<style>
	/* A tab's link fills its content: the link stacks icon and label as the tab does, without underline or own colour. */
	:global(.phone-tab-bar-link) {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		color: inherit;
		text-decoration: none;
	}

	/* Hub Tasks: an 80px surface bar with no root padding. Its tabs hold the spacing: 13px above, 10px below. */
	:global(.phone-tab-bar-bar-ht) {
		--phone-tab-bar-h: 80px;
		--phone-tab-bar-pad: 0;
		--phone-tab-bar-bg: var(--hx-color-surface);
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-tab) {
		padding: 13px 0 10px;
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-tab .phone-tab-bar-ink-muted) {
		color: var(--hx-color-text);
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-tab .phone-tab-bar-label) {
		font-size: 10px;
		font-weight: 400;
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-tab-current .phone-tab-bar-label) {
		font-weight: 600;
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-icon-wrap .phone-tab-bar-count) {
		top: -7px;
		width: 16px;
		height: 16px;
		padding: 0;
		line-height: 16px;
	}

	:global(.phone-tab-bar-bar-ht .phone-tab-bar-icon-wrap .phone-tab-bar-count-error) {
		color: var(--hx-color-surface-card);
	}

	/* Tracker Reminders: a 76px surface bar; 22px icons, the current icon in primary ink; tab content 9px lower. */
	:global(.phone-tab-bar-bar-tr) {
		--phone-tab-bar-h: 76px;
		--phone-tab-bar-pad: 6px 8px 14px;
		--phone-tab-bar-bg: var(--hx-color-surface);
		--phone-tab-bar-icon-size: 22px;
	}

	:global(.phone-tab-bar-bar-tr .phone-tab-bar-tab) {
		padding-top: 9px;
	}

	:global(.phone-tab-bar-bar-tr .phone-tab-bar-tab .phone-tab-bar-ink-muted) {
		color: var(--hx-color-text-muted);
	}

	:global(.phone-tab-bar-bar-tr .phone-tab-bar-icon-wrap .phone-tab-bar-ink-current) {
		color: var(--hx-color-primary-ink);
	}

	:global(.phone-tab-bar-bar-tr .phone-tab-bar-tab .phone-tab-bar-label) {
		font-weight: 600;
	}

	/* Game Mechanics: a 69px background bar; 12px labels at 16.8px, every tab and icon in chip grey; tab content 5px lower. */
	:global(.phone-tab-bar-bar-gm) {
		--phone-tab-bar-h: 69px;
		--phone-tab-bar-pad: 6px 4px 10px;
		--phone-tab-bar-bg: var(--hx-color-background);
		--phone-tab-bar-line: var(--hx-color-surface-card-line);
		--phone-tab-bar-icon-size: 22px;
	}

	:global(.phone-tab-bar-bar-gm .phone-tab-bar-tab) {
		padding-top: 5px;
	}

	:global(.phone-tab-bar-bar-gm .phone-tab-bar-tab .phone-tab-bar-ink-muted) {
		color: var(--hx-color-chip-grey-text);
	}

	:global(.phone-tab-bar-bar-gm .phone-tab-bar-tab .phone-tab-bar-label) {
		font-size: 12px;
		font-weight: 600;
		line-height: 16.8px;
	}

	/* Vault Entries: a 65px surface bar; 22px icons, 11px labels at weight 600 and normal line height. More is current in primary text. */
	:global(.phone-tab-bar-bar-ve) {
		--phone-tab-bar-h: 65px;
		--phone-tab-bar-pad: 8px 4px 8px 4px;
		--phone-tab-bar-bg: var(--hx-color-surface);
		--phone-tab-bar-icon-size: 22px;
	}

	:global(.phone-tab-bar-bar-ve .phone-tab-bar-tab) {
		gap: 0;
	}

	:global(.phone-tab-bar-bar-ve .phone-tab-bar-tab > *) {
		padding-top: 5px;
	}

	:global(.phone-tab-bar-bar-ve .phone-tab-bar-tab .phone-tab-bar-ink-muted) {
		color: var(--hx-color-text-muted);
	}

	:global(.phone-tab-bar-bar-ve .phone-tab-bar-tab .phone-tab-bar-ink-current) {
		font-weight: 600;
	}

	:global(.phone-tab-bar-bar-ve .phone-tab-bar-tab .phone-tab-bar-label) {
		line-height: normal;
		margin-top: -1px;
	}
</style>
