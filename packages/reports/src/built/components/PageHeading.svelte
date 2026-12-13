<script lang="ts">
import type { PageHeadingProps } from './PageHeading.types';
let { countLabel, subtitle, title }: PageHeadingProps = $props();
</script>

<header class="ny-head" data-part="PageHeading">
  <div class="ny-heading">
    <div class="ny-title-row">
      <h1 id="ny-title" class="ny-title" data-field="title">{title}</h1>
      <span class="hx-pill" data-field="countLabel">{countLabel}</span>
    </div>
    <p class="ny-summary" data-field="subtitle">{subtitle}</p>
  </div>
</header>

<style>
.ny-head { --bg: #f2efe3; --surface: #ffffff; --ink: #162432; --muted: #506274; --border: #d5d0c0; --accent: #f3c33b; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 24px 32px; max-width: 1208px; margin: 0 auto; text-align: left; color: var(--ink); }
.ny-head * { box-sizing: border-box; }
.ny-heading { min-width: 0; text-align: left; }
.ny-title-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
h1.ny-title { margin: 0; font-size: 48px; font-weight: 700; line-height: 1.1; letter-spacing: -0.02em; color: var(--ink); }
.hx-pill { display: inline-flex; align-items: center; padding: 4px 12px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); font-size: 14px; font-weight: 600; color: var(--muted); }
p.ny-summary { margin: 8px 0 0; font-size: 16px; line-height: 1.45; color: var(--muted); }
@media (max-width: 900px) {
.ny-head { gap: 14px; max-width: 696px; }
.ny-title-row { gap: 12px; }
h1.ny-title { font-size: 38px; }
.hx-pill { padding: 4px 10px; font-size: 13px; }
}
@media (max-width: 600px) {
.ny-head { flex-direction: column; align-items: flex-start; gap: 10px; max-width: 358px; }
.ny-heading { width: 100%; }
.ny-title-row { gap: 10px; }
h1.ny-title { font-size: 32px; }
.hx-pill { padding: 3px 10px; font-size: 13px; }
p.ny-summary { margin-top: 6px; font-size: 14px; }
}
</style>
