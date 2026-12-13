<script lang="ts">
	import './HubSettingsPage.css';
	import type { HubSettingsPageProps } from './HubSettingsPage.types';

	let {
		appearance,
		manage,
		open,
		download,
		lightMode = 'Light mode',
		value = '2 devices',
		value2 = '4 projects',
		macApp = 'Mac app'
	}: HubSettingsPageProps = $props();
</script>

<main class="ny hub-settings-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Settings</h1>
				<p class="ny-summary">Your preferences and connected tools</p>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><circle cx="12" cy="12" r="3" /><path
									d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H6.6v-2.4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14h-.2a1.7 1.7 0 0 0-1.6 1z"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Theme</p>
							<p class="ny-kind">This device</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="lightMode">{lightMode}</h2>
					<button
						id="pg-appearance"
						aria-label="Appearance"
						class="ny-review"
						type="button"
						data-action="appearance"
						onclick={appearance}
						>Appearance <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><rect x="5" y="2.5" width="14" height="19" rx="2" /><path
									d="M9 18h6M2 7v10M22 7v10"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Devices</p>
							<p class="ny-kind">Signed in</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="value">{value}</h2>
					<button
						id="pg-manage"
						aria-label="Manage"
						class="ny-review"
						type="button"
						data-action="manage"
						onclick={manage}
						>Manage <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6M8 10h.01M16 10h.01" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Projects</p>
							<p class="ny-kind">Shared</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="value2">{value2}</h2>
					<button
						id="pg-open"
						aria-label="Open"
						class="ny-review"
						type="button"
						data-action="open"
						onclick={open}
						>Open <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4h12v13H6zM9 20h6M12 17v3M9 8h6M9 11h6" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Harness</p>
							<p class="ny-kind">macOS</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="macApp">{macApp}</h2>
					<button
						id="pg-download"
						aria-label="Download"
						class="ny-review"
						type="button"
						data-action="download"
						onclick={download}
						>Download <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M12 3v12m-5-5 5 5 5-5M5 20h14" /></svg
						></button
					>
				</article>
			</li>
		</ul>
	</div>
</main>
