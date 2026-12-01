# Session cards: purchases, weather and maps in the agent chat

Design only. Three rich cards that appear inline in a Harness agent chat on Hub web, the Mac app and the iPhone app. Build items: purchases `syvmhk`, weather `sqm1j6`, maps `9wtdzr`. The cards are for Harness now and will carry over to Harbor later, so the components and payloads below hold nothing Harness-specific.

All names, stores, places and numbers in the artboards are sample content.

## Where the cards live

- The chat is the existing overlay: a 392 px dock on web and Mac (cards are 360 px wide) and a full sheet on iPhone (cards are 358 px wide). One card drawing covers both widths.
- A card is a full-width item in the thread, between message bubbles. It uses the Send card shell: 12 px radius, 12 px padding, 10 px gaps, 44 px buttons.
- A card is a compact summary with at most two one-tap buttons. It never holds a text field. Anything longer opens the **expanded view**: a dialog on web and Mac, a full sheet on iPhone. The only text field in this design (a note to the agent when declining) is in the expanded approval view on web and Mac.
- Tapping anywhere on a card that shows a chevron opens its expanded view.
- A card with the same `id` replaces the earlier one in place (searching, then results; ordered, then shipped), so the thread does not grow or jump.
- Red is used only for a real failure. Closed, declined, expired and refunded are neutral.
- Every link is a real link. Store, tracking, phone and website links open outside the app.
- Motion: state changes cross-fade over 250 ms; the expanded view eases in; `prefers-reduced-motion` turns both off.
- Every artboard shows the MOCK badge in the chat header, because the first build runs on fixtures (see Mock mode).

## Artboards

Each renders in light and dark with `bun run dev -- design render session-cards`.

| Card | In the chat | Expanded | States |
| --- | --- | --- | --- |
| Purchases: options | `PurchaseResults{Desktop,Mac,Phone}` | `PurchaseCompare{Desktop,Phone}` | `PurchaseStates` |
| Purchases: approval | `PurchaseApproval{Desktop,Mac,Phone}`, `PurchaseWaitingDesktop`, `PurchaseFaceIdPhone` | `PurchaseApprovalDetail{Desktop,Phone}` | `PurchaseStates` |
| Purchases: receipt | `PurchaseReceipt{Desktop,Mac,Phone}` | `PurchaseReceiptDetail{Desktop,Phone}` | `PurchaseStates` |
| Purchases: product pictures | all purchase cards | all purchase expanded views | `PurchaseImageStates` |
| Weather | `Weather{Desktop,Mac,Phone}` | `WeatherExpanded{Desktop,Phone}` | `WeatherStates` |
| Maps: places | `MapPlaces{Desktop,Mac,Phone}` | `MapPlacesExpanded{Desktop,Phone}` | `MapStates` |
| Maps: one place | `MapPlace{Desktop,Phone}` | `MapPlaceExpanded{Desktop,Phone}` | `MapStates` |
| Maps: route | `MapRoute{Desktop,Phone}` | `MapPlaceExpanded{Desktop,Phone}` | `MapStates` |

State sheets cover loading, empty, error and every other state of that card family.

## How an agent emits a card

The agent sends one typed block in its message. Clients that do not know a `kind` show `text` as a normal bubble, so an old app never shows a blank.

```ts
type SessionCard<K extends string, D> = {
	type: 'card';
	kind: K;
	version: 1;
	id: string; // a later block with the same id replaces this card in place
	state: 'loading' | 'ready' | 'empty' | 'error';
	text: string; // plain-text fallback, also read by screen readers
	data?: D; // present when ready, optional when empty
	problem?: { code: string; title: string; detail?: string; canRetry?: boolean };
	source?: { name: string; url?: string; fetchedAt: string }; // ISO time
	mock?: true; // shows the MOCK badge
};
type Money = { amount: string; currency: string }; // decimal string and ISO 4217, never a float
```

Buttons are not part of the payload. The client derives them from `kind`, `state` and `data`, and a tap goes back to the session as `{ type: 'card.action', cardId, action, value? }` (`retry`, `choose`, `mode`, `widen`). Approve and Decline are the exception: they go through the host app's approval flow, never through the agent.

### Purchases

```ts
// A picture of the product. Optional everywhere: send it only when the agent really has one for this product.
type ProductImage = {
	url: string; // served by the host app from its own cache, never a store or third-party hotlink
	alt: string; // what the picture shows, for example "Tonal Hush 2 headphones in black"
	source: { name: string; url: string }; // the page the picture came from, shown as a link in expanded views
};

type PurchaseOptions = SessionCard<'purchase.options', {
	query: string;
	checkedAt: string;
	options: Array<{ // 1 to 6; the chat card shows 3
		id: string;
		name: string;
		image?: ProductImage;
		price: Money;
		store: { name: string; url: string };
		rating?: { value: number; count: number };
		delivery?: { by?: string; cost?: Money };
		returnsDays?: number;
		specs?: Array<{ label: string; value: string }>;
		note?: string; // one line: why, or why not
		pick?: boolean; // at most one
	}>;
}>;

type PurchaseApproval = SessionCard<'purchase.approval', {
	approvalRef: string; // opaque id of the host app's approval; the card never carries payment data
	status: 'asked' | 'confirming' | 'paying' | 'paid' | 'declined' | 'expired' | 'failed';
	total: Money;
	previousTotal?: Money; // set when the price changed and a new approval is needed
	merchant: { name: string; url: string };
	items: Array<{ name: string; quantity: number; price: Money; image?: ProductImage }>;
	delivery?: Money;
	tax?: { amount: Money; included: boolean };
	reason: string; // why the agent wants this, one or two sentences
	askReason?: { code: 'always' | 'over_limit' | 'price_changed' | 'new_merchant'; text: string };
	payment: { label: string }; // "Visa ending 4821", nothing more
	deliverTo?: { label: string }; // "Home", never the address
	arrives?: string;
	expiresAt: string;
	optionId?: string; // the option this came from
}>;

type PurchaseReceipt = SessionCard<'purchase.receipt', {
	approvalRef: string;
	orderId: string;
	status: 'ordered' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'refunded';
	merchant: { name: string; url: string };
	total: Money;
	items: Array<{ name: string; quantity: number; price: Money; image?: ProductImage }>;
	paidAt: string;
	payment: { label: string };
	approvedBy: { label: string; at: string };
	arrives?: string;
	carrier?: { name: string; trackingUrl?: string };
	returnsUntil?: string;
	links: { order?: string; invoice?: string };
}>;
```

#### Product pictures

Cards show the product picture whenever the payload has one.

| Where | Size | Without `image` |
| --- | --- | --- |
| Results rows, Needs you list card | 56 px thumbnail | plain tile with a bag icon, so rows stay aligned |
| Compare | 88 px tall column thumbnail on web and Mac, 56 px on iPhone | the same bag tile |
| Open approval (asked, confirming, paying, price changed, over limit) and receipt (ordered, shipped, out for delivery, delivered) cards | large, full card width, 132 px tall | the large box is left out; the card closes up |
| Closed approval (paid, declined, expired, failed) and refunded or cancelled receipt | 56 px thumbnail beside the product name | the bag tile |
| Expanded approval and receipt | large, 176 px tall on web and Mac, 132 px on iPhone, with "Picture from …" linking to `source.url` | picture and link are both left out |

- The whole product is always visible (`object-fit: contain`, never cropped) on a white tile, dimmed slightly in dark mode.
- **Loading:** a flat skeleton in the final box, so nothing moves when the picture arrives (250 ms cross-fade, off with `prefers-reduced-motion`). Text, prices and buttons work at once; approving never waits for a picture.
- **Did not load** (error, or nothing after 10 s): same box, neutral, with a crossed-picture icon; large boxes also say "Picture didn’t load". Never red. In expanded views the source link stays.
- A card with several items shows the first item's picture on the card and in the large expanded box.
- The host fetches the picture, not the client: https only, with size and time limits, JPEG, PNG or WebP only (no SVG from the web), re-encoded with metadata removed. This keeps the store from tracking the viewer. A picture that fails these checks counts as "did not load".
- Take the picture from the product's own page. Never use a generated or look-alike picture: an approval must not show the wrong product.
- Cost: no new paid API; the picture comes from the page the agent already visits. Whether a store's terms allow caching its pictures is not checked here; check in `syvmhk`.
- Mock mode: fixtures ship the picture bytes inside the build (no network) and cover loaded, loading, did not load and no picture. The artboards use drawn sample pictures.

Approval flow. The agent emits `purchase.approval` with `status: 'asked'`. The host app creates a normal needs-you ask from it, so the same request shows in the Needs you list (compact card with Approve and Decline, drawn in `PurchaseStates`) and in the chat. Approve on any surface starts a Vault phone approval: on web and Mac the card turns to "Confirm on your iPhone" with a countdown; on iPhone the Face ID sheet opens directly. Only after Face ID does the Vault release the card to the checkout runner; the agent and the card payload never see the card number. A changed total, a failed payment and an expired request each need a fresh approval. Taps that pay use the existing `money` confirm step.

Data and cost. Options come from pages the agent already visited with its browsing tool, with the store URL per option, so there is no new paid API: the cost is model tokens for the search. Product-search APIs (for example SerpApi, or store affiliate APIs) are optional later and are paid or need an approved affiliate account; decide in `syvmhk`. Receipts and delivery status come from the store's confirmation page and the order emails the agent can already read. Paying costs the purchase itself, so a real end-to-end test costs real money and takes minutes: mock mode first is required.

### Weather

```ts
type WxCode = 'clear' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'sleet' | 'thunder' | 'wind';
type Weather = SessionCard<'weather', {
	places: Array<{ // 1 = the single card; 2 to 5 = the "several places" card
		name: string;
		region?: string;
		lat: number;
		lon: number;
		timezone: string; // IANA; all times on the card are local to the place
		units: { temp: 'C' | 'F'; wind: 'kmh' | 'mph'; precip: 'mm' | 'in' };
		now?: { at: string; temp: number; feelsLike?: number; code: WxCode; night?: boolean; text: string;
			windSpeed?: number; windDir?: string; humidity?: number; precipChance?: number; precipAmount?: number; uv?: number };
		today?: { high: number; low: number; sunrise?: string; sunset?: string };
		hourly?: Array<{ at: string; temp: number; code: WxCode; night?: boolean; precipChance?: number }>; // up to 24
		daily?: Array<{ date: string; high: number; low: number; code: WxCode; precipChance?: number }>; // up to 7
		alerts?: Array<{ title: string; severity: 'yellow' | 'orange' | 'red'; until?: string; url?: string }>;
	}>;
	range?: { from: string; to: string }; // a date range shows one tile per day instead of the hourly strip
	candidates?: Array<{ label: string; lat: number; lon: number }>; // with state 'empty': the "Which place?" card
}>;
```

The chat card shows now, today's high and low and the next 6 hours. The expanded view shows six detail tiles, 24 hours (12 columns on web and Mac, 8 on iPhone) and 7 days. A card older than one hour says "Updated N h ago".

Data and cost. Recommended: Open-Meteo, which needs no key and is free for non-commercial use (a paid plan is required for commercial use, so check the terms before Harbor reuses it). Alternative: Apple WeatherKit, included with the Apple Developer Program up to a monthly call quota, with required attribution. Both give geocoding or pair with a free geocoder. Cache each place for 10 minutes. One real test is free and takes seconds, but the build still uses fixtures so tests are deterministic and offline. Check current terms and quotas before building; the figures were not re-verified for this design.

### Maps

```ts
type Point = { label: string; lat: number; lon: number };
type Place = {
	id: string;
	name: string;
	category?: string;
	address: string;
	lat: number;
	lon: number;
	open?: { now: boolean; text: string }; // "Closes 18:00", "Opens 08:00 on Wed"
	hours?: Array<{ day: 0 | 1 | 2 | 3 | 4 | 5 | 6; opens: string; closes: string }>; // absent day = closed
	phone?: string;
	website?: string;
	distanceM?: number;
	mapsUrl: string; // universal link that opens the Maps app
};
type Travel = { mode: 'walk' | 'bike' | 'transit' | 'drive'; minutes: number; distanceM: number; path?: string };
type MapImage = { light: string; dark: string; width: number; height: number; attribution: string };

type MapPlace = SessionCard<'map.place', { place: Place; from?: Point; travel?: Travel[]; image?: MapImage }>;
type MapPlaces = SessionCard<'map.places', {
	query: string;
	near?: Point;
	places: Place[]; // the chat card shows 3 and "Show all N"
	total: number;
	image?: MapImage;
	mapsUrl: string;
}>;
type MapRoute = SessionCard<'map.route', {
	from: Point;
	to: Point;
	travel: Travel[];
	selected: Travel['mode'];
	leaveAt?: string;
	arriveAt?: string;
	image?: MapImage;
	mapsUrl: string;
}>;
```

`image` URLs are served by the host app from its own cache, in a light and a dark style. A provider URL that carries a key never reaches the client. Without `image` the card drops the picture and still works. Hours, phone and website are optional because not every source has them; the card hides the row. Without `from` there is no distance, and the card offers "From my location" (asks for location once) or a place from the conversation.

Data and cost. Recommended: the Apple Maps Server API for search, geocoding and travel time, and Apple Maps web snapshots for the static picture; both are included with the Apple Developer Program up to daily quotas, and "Open in Maps" is a free universal link. Opening hours are the gap: Apple's server API does not return them, so hours need OpenStreetMap `opening_hours` (free, patchy) or Google Places (paid per request after a monthly free allowance). Google Maps Static and Places are the paid alternative for everything. Cache a place for a day and a picture for a week. Check current quotas and prices before building; they were not re-verified for this design.

## Mock mode first (for all three build items)

Use the `mock-mode` skill when planning each build item.

- One switch, `HARNESS_CARDS_MOCK=1`, selects mock adapters behind the same provider interfaces (product search, checkout, weather, places, routes, map image). A production guard refuses the switch in a production build, with an automated test.
- Fixtures are deterministic and network-free: one per state drawn here (ready, loading, empty, error, and each approval and order status). The artboards are the reference for each fixture.
- Mock cards show the MOCK badge in the chat header and `MOCK` in logs. An automated test proves zero paid or outbound calls in mock mode, and zero Vault releases.
- Unit, component and E2E tests run in mock mode by default. One real-path release check per card runs behind an explicit flag: weather and maps with a call cap, purchases with a spend cap set by Daniel and a refundable item.
- The owner of each build item refreshes its fixtures when a provider's response changes.

## Left for the build items

- Limits ("ask first above €200", monthly budget per agent) are shown but their settings screen is not designed here.
- Returns and cancellations are asked for in the chat; they have no card of their own yet.
- Units follow the place by default; a per-user °C/°F setting is not designed here.
