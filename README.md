# Daily Calendar Puzzle

Two things live in this repo:

- **The puzzle** (`/`) — the interactive a-puzzle-a-day solver.
- **The drop shipping system** (`/shop`, `/admin`) — a storefront that sells the
  physical boards and routes every order to whichever supplier can fulfill it,
  with no inventory of our own.

## Running it

```bash
npm install
npm run dev        # http://localhost:5000
npm test           # domain, pricing and pipeline tests
npm run check      # typecheck
npm run build      # production bundle
```

With no `DATABASE_URL` the server runs on in-memory storage and seeds a demo
catalog (six products, four suppliers) on boot, so the whole pipeline works on a
fresh checkout. Point `DATABASE_URL` at Postgres and run `npm run db:push` to use
a real database instead.

The operations console at `/admin` asks for the admin token; in development it is
`dev-admin-token`.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | – | Postgres connection; unset means in-memory storage |
| `ADMIN_TOKEN` | `dev-admin-token` (dev only) | Required by every `/api/admin` route. **Unset in production, the admin API stays disabled.** |
| `SEED_DEMO_DATA` | on when no database | Seed demo catalog and suppliers at boot |
| `FULFILLMENT_WORKER` | `true` | Run the background fulfillment worker |
| `FULFILLMENT_WORKER_INTERVAL_MS` | `15000` | How often the worker submits POs and polls tracking |
| `FULFILLMENT_MAX_ATTEMPTS` | `4` | Submission attempts before a shipment is failed |
| `FULFILLMENT_RETRY_BACKOFF_MS` | `30000` | Base delay for exponential retry backoff |
| `SIMULATED_DAY_MS` | `20000` | Real milliseconds that stand for one day of transit in the simulated suppliers |

## How the drop shipping system works

```
checkout ──▶ order ──▶ router ──▶ purchase order per supplier ──▶ worker ──▶ tracking ──▶ delivered
                          │                                          │
                    supplier offers                            supplier adapter
```

**Catalog and offers.** A *product* is what we sell; a *supplier offer* is one
supplier's promise to fulfill it at a cost, with its own stock, lead time and
shipping fee. The same product usually has several offers.

**Routing** (`server/domain/routing.ts`) picks the offer for each line. Suppliers
that are paused, disabled, short on stock or that don't ship to the destination
are excluded with a reason; the rest are ranked by landed cost, lead time and
reliability under one of three strategies (`balanced`, `cheapest`, `fastest`).
Every candidate it considered — chosen or rejected — is recorded, which is what
the routing simulator and the order timeline show.

**Reservation.** Routing decrements the chosen offer's stock, so two simultaneous
checkouts can't both claim the last unit. The stock goes back on the shelf if the
shipment is cancelled or permanently fails.

**Split shipments.** Lines routed to different suppliers become separate purchase
orders, and the order's status is derived from its shipments rather than stored
by hand: `routed → partially_shipped → shipped → delivered`, or
`needs_attention` when something needs a human.

**The worker** (`server/jobs/worker.ts`) submits pending purchase orders, retries
transport failures with exponential backoff, fails them permanently once attempts
run out, and polls suppliers for tracking and delivery. It can also be stepped by
hand from the admin console or `POST /api/admin/worker/tick`.

**Money** is integer cents everywhere. Prices always come from the catalog at
checkout — the client only sends product ids and quantities.

### Adding a real supplier

Supplier integrations sit behind one interface (`server/suppliers/types.ts`):
`submitOrder` and `getShipmentStatus`. The shipped adapters are simulated
(`mock`, `flaky-mock`) plus `manual`, which parks a shipment for an operator to
place by hand and record tracking for. To add a real vendor, write an adapter,
register it with `registerAdapter`, and point a supplier's `adapter` field at it —
nothing in the order pipeline changes.

### API

Storefront (public):

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/shop/products` | Published catalog with availability |
| `GET` | `/api/shop/products/:slug` | One product |
| `POST` | `/api/shop/checkout` | Place an order (prices resolved server-side) |
| `GET` | `/api/shop/orders/:orderNumber?email=` | Customer order tracking |

Admin (requires `x-admin-token`): metrics, products, suppliers, offers, orders,
order reroute/cancel, fulfillment retry/cancel/tracking, routing preview and the
worker tick — see `server/routes/admin.ts`.

### Layout

```
shared/schema.ts        tables, zod payload schemas, domain types
shared/pricing.ts       money, margins, suggested retail prices
shared/api.ts           wire types shared with the React app
server/domain/          routing engine and order-status rollup (pure, tested)
server/suppliers/       adapter interface, simulated adapters, registry
server/services/        catalog, orders, fulfillment, metrics, views
server/routes/          storefront and admin APIs
client/src/pages/       Shop, ProductDetail, Checkout, OrderTracking, Admin
client/src/components/  storefront chrome and the admin panels
```
