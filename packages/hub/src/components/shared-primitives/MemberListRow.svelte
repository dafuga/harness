<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		name: 'Daniel Fugere',
		detail: 'Signed in with Google',
		role: 'Owner'
	};
</script>

<script lang="ts">
	let { name, detail, role }: { name: string; detail: string; role: string } = $props();
</script>

<hx-div class="member-row" data-harness-component="member-list-row">
	<hx-div class="member-person">
		<hx-div class="member-tile">
			<hx-svg class="member-icon" viewBox="0 0 24 24" aria-hidden="true">
				<hx-svg-circle cx="12" cy="9" r="4" />
				<hx-svg-path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
			</hx-svg>
		</hx-div>
		<hx-div class="member-text">
			<hx-span class="member-name">{name}</hx-span>
			<hx-span class="member-detail">{detail}</hx-span>
		</hx-div>
	</hx-div>
	<hx-span class="member-role">{role}</hx-span>
</hx-div>

<style>
	.member-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-16);
		padding: var(--hx-space-16) var(--hx-space-20);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		border-right: 0;
		border-bottom: 0;
		border-left: 0;
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.member-person {
		display: flex;
		align-items: center;
		gap: var(--hx-space-16);
	}

	.member-tile {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-surface-raised);
	}

	.member-icon {
		display: block;
		flex: 0 0 auto;
		box-sizing: border-box;
		width: 20px;
		height: 20px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.member-text {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-4);
	}

	.member-name,
	.member-detail,
	.member-role {
		display: block;
		margin: 0;
		white-space: nowrap;
		letter-spacing: normal;
		line-height: normal;
	}

	.member-name {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-bold);
	}

	.member-detail {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
	}

	.member-role {
		flex: 0 0 auto;
		box-sizing: border-box;
		min-width: 112px;
		padding: var(--hx-space-5) var(--hx-space-12);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-supporting);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		text-align: center;
	}
</style>
