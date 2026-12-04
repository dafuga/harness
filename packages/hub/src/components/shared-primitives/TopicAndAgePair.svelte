<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_nki5ckinoc -->
<script module lang="ts">
	export const example = { topic: 'Atlas · release', age: '12 min ago' };
</script>

<script lang="ts">
	let { topic, age }: { topic: string; age: string } = $props();
</script>

<hx-div class="topic-age" data-harness-component="topic-and-age-pair">
	<hx-span class="topic">{topic}</hx-span>
	<hx-span class="age">
		<hx-svg
			class="clock"
			viewBox="0 0 24 24"
			aria-hidden="true"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<hx-svg-circle cx="12" cy="12" r="9" />
			<hx-svg-path d="M12 7v5l3 2" />
		</hx-svg>
		<hx-span class="age-text">{age}</hx-span>
	</hx-span>
</hx-div>

<style>
	.topic-age {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-width: 0;
		height: 24px;
		border: 0;
		box-shadow: none;
		background: none;
	}

	.topic {
		display: inline-flex;
		align-items: center;
		flex: none;
		height: 24px;
		box-sizing: border-box;
		padding: 0 9px;
		margin: 0;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.age {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
	}

	.clock {
		display: block;
		width: 12px;
		height: 12px;
		margin: 0;
		padding: 0;
		flex: none;
	}

	.age-text {
		white-space: nowrap;
	}
</style>
