# Session cards: purchases, weather, maps and pictures in the agent chat

Design only. Four rich cards that appear inline in a Harness agent chat on Hub web, the Mac app and the iPhone app. Build items: purchases `syvmhk`, weather `sqm1j6`, maps `9wtdzr`; pictures (designed in `2rqsey`) has no build item yet and is built with the others. The cards are for Harness now and will carry over to Harbor later, so the components and payloads below hold nothing Harness-specific.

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
| Pictures: one | `PictureOne{Desktop,Mac,Phone}` | `PictureViewer{Desktop,Phone}`, `PictureZoom{Desktop,Phone}` | `PictureStates`, `PictureShapes`, `PictureViewerStates` |
| Pictures: several | `PictureMany{Desktop,Mac,Phone}` | `PictureAll{Desktop,Phone}` and the viewer above | the same three sheets |
| Pictures: choices | `PicturePick{Desktop,Mac,Phone}` | `PicturePickViewer{Desktop,Phone}` | `PicturePickStates`, `PictureViewerStates` |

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

Buttons are not part of the payload. The client derives them from `kind`, `state` and `data`, and a tap goes back to the session as `{ type: 'card.action', cardId, action, value? }` (`retry`, `choose`, `mode`, `widen`). Buttons that only open something, save or share are handled by the client and send nothing. Approve and Decline are the exception: they go through the host app's approval flow, never through the agent.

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

### Pictures

```ts
// One stored copy of a picture. The url is served by the host app from its own cache, as for ProductImage.
type PictureCopy = { url: string; width: number; height: number }; // pixels, measured by the host

type ShownPicture = {
	id: string; // stable inside the card; the value of `choose` and `retry`
	alt: string; // required, 1 to 300 characters: what the picture shows
	caption?: string; // up to 200
	credit?: string; // up to 120: who made it, and the licence if there is one
	origin: 'web' | 'file' | 'generated';
	source?: { name: string; url: string }; // the page it came from; required when origin is 'web', absent otherwise
	fit?: 'crop' | 'whole'; // default 'crop'; 'whole' for screenshots, charts, plans and documents
	viewOnly?: true; // no Save or Share
} & (
	| { preview: PictureCopy; full: PictureCopy } // preview: cards and grids; full: viewer, zoom, save, share
	| { failed: true } // the host could not get or accept it: shown as "didn't load"
);
// Nothing else survives removal: no caption, credit, description, source or bytes.
type RemovedPicture = { id: string; removed: { reason: 'withdrawn' | 'expired'; at: string } };

type Pictures = SessionCard<'pictures', {
	title: string; // up to 80
	caption?: string; // about the whole set; only with 2 or more pictures
	pictures: Array<ShownPicture | RemovedPicture>; // 1 to 30, in the order shown
	pick?: { // only when the agent offers a choice; then 2 to 8 pictures
		status: 'open' | 'chosen' | 'closed';
		recommendedId?: string; // the agent's pick
		why?: string; // up to 120, one line
		chosenId?: string;
		chosenAt?: string;
		blocking?: true; // the agent waits for the answer: it also shows in Needs you
	};
}>;
```

The agent does not write the copies. It names where each picture is, and the host turns that into the card:

```ts
type PictureInput = Omit<ShownPicture, 'origin' | 'source' | 'preview' | 'full' | 'failed'> & {
	from: { url: string; page: { name: string; url: string } } // origin 'web'; `page` becomes `source`
		| { file: string; generated?: true }; // origin 'file', or 'generated'
};
```

#### Where the image bytes live

This reuses the product picture rules above, with two additions: two sizes, and files from the session's own computer.

- The card never carries image bytes (no base64) and never a third-party link. Clients load only host URLs, through the same signed-in path as the chat. How those bytes travel through the relay to Hub web and the iPhone is for the build item.
- **From the web:** the host fetches, not the client: https only, with size and time limits, JPEG, PNG or WebP only (no SVG from the web), without cookies or sign-ins, and never from a private network address. This keeps the source site from tracking the viewer.
- **From a file** (screenshot, chart, generated art): only a file the session itself can read. The host decodes it to prove it is a picture. Same three formats, so an SVG chart is rendered to PNG first.
- Both are re-encoded with metadata removed, so camera location never leaves the computer. The original file is not changed. Animations show their first frame.
- The copies are kept with the session, not in a short-lived cache: an old chat should still show its pictures. Deleting the session deletes them. When the space limit clears one, it becomes `removed: expired`.
- To remove a picture, the agent sends the card again with that entry as `removed`. The host deletes both copies and clients drop their cached ones. A copy someone already saved or shared stays with them.
- A picture of a real thing must come from the page it names. Generated art is marked `generated` and the card says "Made by the agent". The host sets `web` from the input; it cannot check an agent that leaves `generated` off a file, so the agent instructions must require it.

#### Limits (proposed; confirm in the build item)

| What | Limit |
| --- | --- |
| Pictures per card | 1 to 30; 2 to 8 when picking. More than 30: the agent sends the best ones and a source link |
| Shown in the chat card | one picture; or 4 grid tiles on web and Mac; or on iPhone 6 swipe slides and then a "See all" slide. Choices always all show |
| Input, per picture | 20 MB and 50 megapixels |
| `full` copy | longest side 4096 px, 5 MB. Very long pictures instead keep up to 1440 px wide and 12,000 px tall |
| `preview` copy | longest side 1080 px, 300 KB. Very long pictures: the top 4:5 part |
| Card payload | 64 KB of JSON |
| Kept copies | 150 MB per card, 500 MB per session; the oldest cards' pictures expire first |

A picture over a limit is scaled down. One that still cannot meet it, or has the wrong format, is `failed`.

#### Layout

- **One picture** keeps its own shape between 4:5 and 2.4:1, so nothing is cropped. Taller or wider pictures sit whole inside the box (at least 140 px tall). Taller than 2.5:1 is "very long": the card shows the top with a fade and "Long picture · tap to see it all"; the viewer fits the width and scrolls. A small picture is shown at no more than twice its size.
- **Several on web and Mac:** 2 side by side; 3 with the first one large; 4 in two by two; 5 or more show three and a fourth tile reading "+N more", where N is the total minus 3. The head has a count badge.
- **Several on iPhone:** one large picture at a time with the next one peeking, swiped sideways, with a "1 / 12" badge. The caption and credit follow the visible picture. The grid alternative is drawn in `PictureShapes`; it is not recommended because the tiles get small.
- Grid and swipe boxes crop photos to fill. `fit: 'whole'` pictures are never cropped.
- **Source line:** the credit, then the source as a real link that opens outside the app. A file says "From a file on this session's computer"; generated art says "Made by the agent". On a grid with mixed sources it reads "N sources" and the viewer shows each one. The card clamps the caption to two lines.
- **What a tap does:** a picture opens the viewer at that picture. The "+N more" tile, "See all N" and the head chevron open all pictures (a dialog on web and Mac, a full sheet on iPhone); with one picture the chevron opens the viewer.

#### Full-screen view

It covers the whole window on web and Mac (below the title bar on Mac) and the whole screen on iPhone. It follows the light or dark theme like the cards, and pictures are not dimmed in it.

| | Web and Mac | iPhone |
| --- | --- | --- |
| Next and previous | arrow buttons, ← and → keys, filmstrip | swipe; dots (at most 7 show) |
| Zoom, fit to 4× | − and + buttons, pinch or ⌘ scroll, double-click, keys + − 0 | pinch, double-tap |
| While zoomed | drag or scroll moves the picture; a small map shows where you are; arrows still change picture and return to fit | drag moves; swiping waits until you are back at fit |
| Close | ×, Esc | ×, or swipe down at fit |

It shows the position ("4 of 12"), caption, credit and source, and an **ALT** button that shows the description. The ends do not wrap; the arrow that cannot move is dimmed. The `preview` copy shows at once while `full` loads. If `full` does not load, the preview stays with Try again, and Save and Share wait.

#### States

| State | In the card | Notes |
| --- | --- | --- |
| Card `loading` | skeleton rows, "Getting pictures…" | the count is not known yet |
| Picture loading | flat skeleton in the final box | the box comes from `width` and `height`; 250 ms cross-fade; Save and Share wait |
| Did not load (`failed`, an error, or nothing after 10 s) | neutral box with a crossed picture; a large box adds the description | **Try again** reloads; for a `failed` entry it sends `retry` with the picture id and the host fetches again. With none loaded, one box replaces the grid. A `failed` box with no size is 4:3 |
| Removed | "The agent removed this picture" or "Pictures no longer kept" | no retry, Save or Share; numbering stays; a removed tile opens nothing. All removed closes the card to one line |
| Card `empty` | "No pictures found" and what to try | neutral |
| Card `error` | red problem card with Try again | the only red state, as for the other cards |
| View only | "View only" in the source line | Save and Share are left out; this is a courtesy, not copy protection |

#### Actions

At most two buttons on a card, never a text field. The client derives them.

| Card | Buttons |
| --- | --- |
| One picture | Share, Save |
| Several | See all N |
| Choices, open, with a loaded `recommendedId` | Look closer, Use picture N |
| Choices, open, otherwise | Choose (opens the viewer). If the agent's pick did not load: Try again, Choose |
| Chosen | Change, until the agent closes the pick |
| Viewer | Open source (when there is a `source`), Share, Save; plus "Use picture N" when picking, and "Change pick" after, until the pick closes |
| All pictures | Save all N (only the ones that loaded and allow it) |

- **Save:** web downloads the file; Mac saves to Downloads; iPhone saves to Photos (asking once for add-only access). **Share:** the system share sheet on iPhone and Mac, and on web only where the browser can share files, otherwise the button is left out. Both use the `full` copy and share the file, never the private host URL.
- **Use this one:** a tap on a tile only opens it; picking needs the "Use picture N" button. It sends `{ type: 'card.action', cardId, action: 'choose', value: pictureId }`. The button shows "Sending…", then the agent's replacement card shows the pick. If it is not sent, the card stays open with Try again. Change shows the choices again and sends a new `choose`. Once the status is `closed`, a late tap changes nothing and the card shows the closed state.
- A pick is only an answer to the agent. It never approves a payment, a post or anything else that has its own approval.
- With `blocking`, the host also makes a normal needs-you ask: a compact list card with thumbnails, "Choose" and "Use picture N". Answering in either place answers both.

#### Accessibility

Every tile is a button named "Picture 4 of 12: <alt>" (adding "agent's pick" or "your pick"). On iPhone, VoiceOver steps through the swipe strip as one adjustable control. The viewer keeps keyboard focus inside, returns it to the opening tile when closed, and announces each new picture. Targets are at least 44 px. `prefers-reduced-motion` turns off the cross-fade, zoom easing and sheet motion. The card's `text` lists the title and each description, so older apps and screen readers still get the content.

Data and cost. No new paid API: pictures come from pages the agent already visits or files it already has. If an agent makes pictures with an image model, that tool has its own cost, outside the card. One real end-to-end check is free and should take under a minute on web (an estimate, not measured); checking Save and Share on a real iPhone needs an install and takes longer. Whether a site's terms allow keeping copies of its pictures is not checked here; check in the build item.

## Mock mode first (for all four cards)

Use the `mock-mode` skill when planning each build item.

- One switch, `HARNESS_CARDS_MOCK=1`, selects mock adapters behind the same provider interfaces (product search, checkout, weather, places, routes, map image, picture fetch and import). A production guard refuses the switch in a production build, with an automated test.
- Fixtures are deterministic and network-free: one per state drawn here (ready, loading, empty, error, and each approval and order status). The artboards are the reference for each fixture.
- Pictures fixtures ship their picture bytes in the build and cover one, several (12) and choices (2, 3, 4, 8); every shape in `PictureShapes`; and loading, failed, withdrawn, expired, empty, error, view only and each pick state. The intake rules (formats, size limits, metadata removed, SVG and private addresses refused) get tests on local fixture files.
- Mock cards show the MOCK badge in the chat header and `MOCK` in logs. An automated test proves zero paid or outbound calls in mock mode, and zero Vault releases.
- Unit, component and E2E tests run in mock mode by default. One real-path release check per card runs behind an explicit flag: weather and maps with a call cap, pictures with a cap of one card from one approved page plus one local file, purchases with a spend cap set by Daniel and a refundable item.
- The owner of each build item refreshes its fixtures when a provider's response changes.

## Left for the build items

- Limits ("ask first above €200", monthly budget per agent) are shown but their settings screen is not designed here.
- Returns and cancellations are asked for in the chat; they have no card of their own yet.
- Units follow the place by default; a per-user °C/°F setting is not designed here.
- Pictures: video, animation, editing or drawing on a picture, picking more than one, and a gallery across sessions are not designed here.
