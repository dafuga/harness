<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import type { VaultSavedCard, VaultSavedLogin } from './VaultPage.types';

	let {
		logins = [],
		cards = [],
		query = '',
		onQueryChange,
		onToggleLogin,
		onAddLogin,
		onAddCard
	}: {
		logins?: readonly VaultSavedLogin[];
		cards?: readonly VaultSavedCard[];
		query?: string;
		onQueryChange?: (next: string) => void;
		onToggleLogin?: (id: string, next: boolean) => void;
		onAddLogin?: () => void;
		onAddCard?: () => void;
	} = $props();

	const needle = $derived(query.trim().toLowerCase());
	const filteredLogins = $derived(
		needle
			? logins.filter((item) =>
					[item.title, item.site, item.description].join(' ').toLowerCase().includes(needle)
				)
			: logins
	);
	const filteredCards = $derived(
		needle
			? cards.filter((item) => [item.label, item.last4].join(' ').toLowerCase().includes(needle))
			: cards
	);
</script>

<hx-div class="vp-saved-stack">
	<hx-div class="vp-search-wrap" role="search">
		<hx-input
			type="search"
			class="vp-search"
			value={query}
			placeholder="Find a login or card"
			aria-label="Find a login or card"
			oninput={(event: Event) => onQueryChange?.((event.currentTarget as HTMLInputElement).value)}
		/>
	</hx-div>

	<ListGroup title="Logins" label={onAddLogin ? '+ Add login' : undefined} open={onAddLogin}>
		{#if filteredLogins.length === 0}
			<EmptyMessage
				kind="empty"
				title={needle ? 'No matching logins' : 'No saved logins'}
				text={needle
					? 'Try another site or account name.'
					: 'Add a login on your iPhone so agents can sign in without seeing the password.'}
			/>
		{:else}
			{#each filteredLogins as login (login.id)}
				<hx-div class="vp-decision-row">
					<hx-span class="t">
						<hx-strong>{login.title}</hx-strong>
						<hx-span class="sub"
							>{[login.site, login.description, login.lastUsed].filter(Boolean).join(' · ')}</hx-span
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
		{/if}
		<hx-p class="vp-note"
			>Passwords stay hidden. Agents can sign in to logins you switch on, and never see a password.</hx-p
		>
	</ListGroup>

	<ListGroup title="Cards" label={onAddCard ? '+ Add card' : undefined} open={onAddCard}>
		{#if filteredCards.length === 0}
			<EmptyMessage
				kind="empty"
				title={needle ? 'No matching cards' : 'No saved cards'}
				text={needle
					? 'Try another card name or last four digits.'
					: 'Add a card on your iPhone to fill payment forms with Face ID.'}
			/>
		{:else}
			{#each filteredCards as card (card.id)}
				<hx-div class="vp-decision-row">
					<hx-span class="t">
						<hx-strong>{card.label}</hx-strong>
						<hx-span class="sub"
							>{[`•••• ${card.last4}`, card.usedFirst ? 'Used first' : '', 'Face ID']
								.filter(Boolean)
								.join(' · ')}</hx-span
						>
					</hx-span>
					<hx-span class="vp-pill vp-pill-muted">On your iPhone</hx-span>
				</hx-div>
			{/each}
		{/if}
		<hx-p class="vp-note"
			>Full card numbers are never shown. Cards stay on your iPhone behind Face ID.</hx-p
		>
	</ListGroup>
</hx-div>
