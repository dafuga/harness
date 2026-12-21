<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import ListGroup from './ListGroup.svelte';
	import type { VaultProjectedRow, VaultSavedLogin } from './VaultPage.types';

	let {
		logins = [],
		decisions = [],
		onToggleLogin
	}: {
		logins?: readonly VaultSavedLogin[];
		decisions?: readonly VaultProjectedRow[];
		onToggleLogin?: (id: string, next: boolean) => void;
	} = $props();
</script>

<hx-div class="oh-two">
	{#if logins.length > 0}
		<ListGroup title="Saved logins and cards">
			{#each logins as login (login.id)}
				<hx-div class="vp-decision-row">
					<hx-span class="t">
						<hx-strong>{login.title}</hx-strong>
						<hx-span class="sub"
							>{[login.description, login.lastUsed].filter(Boolean).join(' · ')}</hx-span
						>
					</hx-span>
					<hx-button
						type="button"
						class="vp-toggle"
						role="switch"
						aria-checked={login.enabled ? 'true' : 'false'}
						aria-disabled={!onToggleLogin ? 'true' : undefined}
						aria-label={`Agents may use ${login.title}`}
						onclick={() => onToggleLogin?.(login.id, !login.enabled)}
					>
						<hx-span class="vp-toggle-knob" aria-hidden="true"></hx-span>
					</hx-button>
				</hx-div>
			{/each}
			<hx-p class="vp-note">Agents can use what is switched on. They never see it.</hx-p>
		</ListGroup>
	{/if}
	{#if decisions.length > 0}
		<ListGroup title="Recent decisions">
			{#each decisions as decision (decision.key)}
				<hx-div class="vp-decision-row">
					<hx-span
						class={'dot ' +
							(decision.status === 'Approved'
								? 'ok'
								: decision.status === 'Denied'
									? 'vp-dot-err'
									: '')}
						aria-hidden="true"
					></hx-span>
					<hx-span class="t">
						<hx-strong>{decision.task}</hx-strong>
						{#if decision.time}<hx-span class="sub">{decision.time}</hx-span>{/if}
					</hx-span>
					<hx-span class="vp-decision-label">{decision.status}</hx-span>
				</hx-div>
			{/each}
		</ListGroup>
	{/if}
</hx-div>
