// @harness-uid u_sc4p9w2m8k
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

export type SessionCardName = 'PurchaseCard' | 'WeatherCard' | 'MapCard' | 'PictureCard';
const NAMES: readonly SessionCardName[] = ['PurchaseCard', 'WeatherCard', 'MapCard', 'PictureCard'];
const compOf = (n: SessionCardName) => `packages/reports/src/built/components/${n}.svelte`;

export function sessionCardName(target: string): SessionCardName | null {
	const t = target.trim().toLowerCase();
	return NAMES.find((n) => n.toLowerCase() === t) ?? null;
}

export function isSessionCardTarget(target: string): boolean {
	return sessionCardName(target) !== null;
}

const loc = (comp: string, kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
	kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
	module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
});

export function sessionCardDefaultBindings(name: SessionCardName): BindingLike[] {
	const c = compOf(name);
	const common: BindingLike[] = [
		loc(c, 'field', 'article.sc-card', `${name} payload`, 'card', `${name.toLowerCase()}-data`),
		loc(c, 'field', 'article.sc-card[data-expanded]', 'Expanded view flag', 'expanded', `${name.toLowerCase()}-expanded`),
		loc(c, 'field', 'div.sc-status[data-status="loading"]', 'Loading flag', 'loading', `${name.toLowerCase()}-status`),
		loc(c, 'field', 'div.sc-status[data-status="error"]', 'Load error', 'loadError', `${name.toLowerCase()}-status`),
		loc(c, 'action', 'button.sc-btn--expand', 'Open expanded view', 'onExpand', `${name.toLowerCase()}-expand`),
		loc(c, 'action', 'button.sc-btn--close', 'Close expanded view', 'onClose', `${name.toLowerCase()}-close`)
	];
	if (name === 'PurchaseCard') return [...common, loc(c, 'action', 'button.sc-btn--approve', 'Approve purchase (triggers iPhone Face ID)', 'onApprove', 'purchase-approve'), loc(c, 'action', 'button.sc-btn--decline', 'Decline purchase', 'onDecline', 'purchase-decline')];
	if (name === 'MapCard') return [...common, loc(c, 'action', 'button.sc-btn--maps', 'Open in Maps', 'onOpenMaps', 'map-open')];
	if (name === 'PictureCard') return [...common, loc(c, 'action', 'button.sc-btn--choose', 'Choose picture option', 'onChoose', 'picture-choose'), loc(c, 'action', 'button.sc-btn--next', 'Next picture in viewer', 'onNavigate', 'picture-navigate')];
	return common;
}

export function sessionCardSlotMap(name: SessionCardName): ComponentSlotMap {
	const c = compOf(name);
	return {
		component: c,
		containerSelector: 'article.sc-card',
		slots: [
			{ selector: 'article.sc-card', kind: 'body', label: `${name} content inside chat message`, source: 'card' },
			{ selector: 'div.sc-status[data-status="error"]', kind: 'meta', label: 'Error banner', source: 'loadError', optional: true }
		]
	};
}

const wrap = (name: SessionCardName, over: Record<string, unknown>) => ({
	[compOf(name)]: { expanded: false, loading: false, loadError: null, ...over }
});

const PURCHASE_RESULTS = { mode: 'results', title: '3 options · headphones under €300', subtitle: '3 stores · prices checked 14:02', options: [{ id: 'p-1', name: 'Tonal Hush 2', store: 'Nordlys Audio', price: '€249.00', rating: '4.6 (3,312)', pick: true }, { id: 'p-2', name: 'Aerial Q45', store: 'Soundhaus', price: '€279.00', rating: '4.7 (2,140)', pick: false }] };
const PURCHASE_APPROVAL = { mode: 'approval', title: 'Approve this purchase?', total: '€249.00', merchant: 'Nordlys Audio', item: 'Tonal Hush 2 headphones', paymentMethod: 'Visa ending 4821', delivery: 'Free delivery' };
const WEATHER_DATA = { location: 'Ghent, Belgium', localTime: '14:00 local time', temp: '7°', condition: 'Light rain', highLow: 'High 9° · Low 3°', feelsLike: 'Feels like 4° · Wind 18 km/h', source: 'Open-Meteo', hours: [{ time: '15:00', temp: '7°', rain: '60%' }, { time: '16:00', temp: '7°', rain: '70%' }, { time: '17:00', temp: '6°', rain: '30%' }], days: [{ label: 'Day 1', summary: 'Light rain', range: '9° / 3°' }, { label: 'Day 2', summary: 'Partly cloudy', range: '8° / 2°' }] };
const MAP_PLACES = { mode: 'places', title: 'Coffee near Hotel Vaart', subtitle: '6 places · 5 open now', hasMapImage: true, places: [{ id: 'pl-1', name: 'Bakkerij Noord', distance: '350 m', hours: 'Open until 17:00', address: 'Vlasmarkt 3', open: true }, { id: 'pl-2', name: 'Café Mirlo', distance: '650 m', hours: 'Open until 18:00', address: 'Korenmarkt 12', open: true }] };
const MAP_ROUTE = { mode: 'route', title: '8 min · 650 m on foot', subtitle: 'Hotel Vaart to Café Mirlo', hasMapImage: true, modes: [{ label: 'Walk 8 min', active: true }, { label: 'Bike 3 min', active: false }, { label: 'Transit 7 min', active: false }] };
const PICTURE_PICK = { mode: 'pick', title: 'Pick a cover for the invite', subtitle: 'Made by the agent · 3 choices', note: '2 is my pick: the title stays readable on a phone.', items: [{ id: 'img-1', label: '1 · Warm paper', pick: false }, { id: 'img-2', label: '2 · Bold type', pick: true }, { id: 'img-3', label: '3 · Botanical', pick: false }] };

export function sessionCardStates(name: SessionCardName): StateLike[] {
	const tail: StateLike[] = [
		{ name: 'empty', when: 'No card data supplied', shows: 'Calm empty notice', fixtureProps: wrap(name, { card: null }) },
		{ name: 'loading', when: 'loading prop is true', shows: 'Calm loading placeholder', fixtureProps: wrap(name, { card: null, loading: true }) },
		{ name: 'error', when: 'loadError carries failure text', shows: 'Visible error banner', fixtureProps: wrap(name, { card: null, loadError: `Could not load ${name}.` }) },
		{ name: 'disabled', notApplicable: 'Read-only states are covered per card mode.' },
		{ name: 'offline', notApplicable: 'Offline connectivity is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Purchase approval is covered by PurchaseCard approval state.' }
	];
	if (name === 'PurchaseCard') return [
		{ name: 'populated', when: 'Agent shows product options with Agent’s pick', shows: 'Options list, "Nothing is bought without asking you", Compare button', fixtureProps: wrap(name, { card: PURCHASE_RESULTS }) },
		{ name: 'approval', when: 'Agent asks before paying', shows: 'Total incl. VAT, merchant, Visa ending 4821, Decline / View full order / Approve + Face ID note', fixtureProps: wrap(name, { card: PURCHASE_APPROVAL }) },
		{ name: 'waitingFaceId', when: 'Approved on computer, waiting for iPhone Face ID', shows: 'Amber notice "Approved on this computer. Confirm with Face ID on your iPhone."', fixtureProps: wrap(name, { card: { ...PURCHASE_APPROVAL, mode: 'waitingFaceId' } }) },
		{ name: 'receipt', when: 'Order paid with delivery status', shows: 'Paid pill, delivery status, View full receipt button', fixtureProps: wrap(name, { card: { ...PURCHASE_APPROVAL, mode: 'receipt', deliveryStatus: 'Order confirmed' } }) },
		{ name: 'declined', when: 'User declined the purchase', shows: 'Declined pill and "Nothing was charged."', fixtureProps: wrap(name, { card: { ...PURCHASE_APPROVAL, mode: 'declined' } }) },
		{ name: 'expanded', when: 'Compare or full order/receipt view open', shows: 'Expanded comparison/order details with Close button', fixtureProps: wrap(name, { card: PURCHASE_RESULTS, expanded: true }) },
		...tail
	];
	if (name === 'WeatherCard') return [
		{ name: 'populated', when: 'Current weather and next hours in chat', shows: 'Location, temp, condition, high/low, hourly strip, 7-day forecast button', fixtureProps: wrap(name, { card: WEATHER_DATA }) },
		{ name: 'expanded', when: '24-hour and 7-day forecast expanded', shows: '7-day forecast list with Close button', fixtureProps: wrap(name, { card: WEATHER_DATA, expanded: true }) },
		{ name: 'warning', when: 'Active weather advisory', shows: 'Amber advisory banner with plain warning text', fixtureProps: wrap(name, { card: { ...WEATHER_DATA, warning: 'Strong wind gusts up to 65 km/h.' } }) },
		{ name: 'staleData', when: 'Refresh failed, showing last reading', shows: 'Old data pill and quiet stale notice', fixtureProps: wrap(name, { card: { ...WEATHER_DATA, staleNotice: 'Showing last reading. Refresh failed just now.' } }) },
		...tail
	];
	if (name === 'MapCard') return [
		{ name: 'populated', when: 'List of places with map preview in chat', shows: 'Map preview, numbered places with distance/hours, Show all button', fixtureProps: wrap(name, { card: MAP_PLACES }) },
		{ name: 'route', when: 'Route with travel time and transport modes', shows: 'Travel time, mode pills (Walk/Bike/Transit), Open in Maps button', fixtureProps: wrap(name, { card: MAP_ROUTE }) },
		{ name: 'closedPlace', when: 'Single place that is currently closed', shows: 'Closed pill and next opening time', fixtureProps: wrap(name, { card: { mode: 'place', title: 'Koffie Lume', subtitle: '800 m · Sluizeken 40', open: false, hours: 'Opens at 08:30', hasMapImage: true } }) },
		{ name: 'noMapImage', when: 'Map picture unavailable', shows: 'Fallback address/place list without broken image', fixtureProps: wrap(name, { card: { ...MAP_PLACES, hasMapImage: false } }) },
		{ name: 'expanded', when: 'Larger map and full place list open', shows: 'Expanded map view with Close button', fixtureProps: wrap(name, { card: MAP_PLACES, expanded: true }) },
		...tail
	];
	return [
		{ name: 'populated', when: 'Agent offers picture choices with Agent’s pick', shows: '3 choices, Pick badge, Look closer + Use picture button', fixtureProps: wrap(name, { card: PICTURE_PICK }) },
		{ name: 'one', when: 'Single picture in chat', shows: '4:3 image preview with caption and Open full screen button', fixtureProps: wrap(name, { card: { mode: 'one', title: 'Supper invite', items: [{ id: 'img-1', label: 'Invite cover', pick: false }] } }) },
		{ name: 'many', when: 'Several pictures in a grid with See all', shows: 'Grid thumbnails and See all button', fixtureProps: wrap(name, { card: { mode: 'many', title: '6 pictures', total: 6, items: PICTURE_PICK.items } }) },
		{ name: 'viewer', when: 'Full-screen lightbox viewer open', shows: 'Zoomed picture, Previous/Next, Close (Escape returns focus), Use picture button', fixtureProps: wrap(name, { card: PICTURE_PICK, expanded: true }) },
		{ name: 'removed', when: 'Picture removed or unavailable', shows: 'Plain error banner "This picture could not be loaded or was removed."', fixtureProps: wrap(name, { card: { mode: 'removed', title: 'Picture unavailable' } }) },
		...tail
	];
}

export function normalizeSessionCardPlan<T extends NormalizablePlan>(plan: T): { changed: boolean } {
	const name = sessionCardName(plan.target);
	if (!name) return { changed: false };
	const canonStates = sessionCardStates(name);
	const statesChanged = JSON.stringify(plan.states) !== JSON.stringify(canonStates);
	if (statesChanged) plan.states = canonStates;
	return { changed: statesChanged };
}
