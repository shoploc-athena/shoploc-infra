# Demo data

## Start with the demo data

The demo data gives ready-to-use fictitious accounts, stores, articles and stock. The
`docker-compose.demo.yml` overlay enables it for Lille. To load Paris demo data as well, use
`docker-compose.paris.demo.yml` with the optional Paris overlay. The main `docker-compose.yml` never enables
the demo profile.

1. Configure `.env` and the hosts file as described in the [README](../README.md#configuration).
2. Start the platform with the demo overlay.

> **Warning:** `down -v` deletes the volumes, so **all the data of your local platform** (accounts, stores,
> orders, article images). Run it only before the first demo start, so that no data from a previous run
> (for example the sample products of the `dev` profile) stays mixed with the demo data. The downloaded
> images are kept.

```bash
docker compose -f docker-compose.yml -f docker-compose.demo.yml pull
docker compose -f docker-compose.yml -f docker-compose.demo.yml down -v   # first time only: deletes all local data
docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d --wait
```

3. Open http://lille.shoploc.local:3000 and log in with a Lille account. To start Paris as well, follow
   [RUN.md, section 7](RUN.md#7-start-the-optional-paris-services).

### Demo accounts

All demo accounts use the same fictitious password: **`ShopLoc-Demo-2026`**. It is only valid for the demo
data and must never be used anywhere else.

| City | Role | Email | Store |
|---|---|---|---|
| Lille | Customer | `client.lille@shoploc.example` | |
| Lille | Merchant | `commercant.lille@shoploc.example` | Le Fournil des Flandres |
| Lille | Merchant | `epicerie.lille@shoploc.example` | L'Épicerie Verte |
| Lille | Merchant | `librairie.lille@shoploc.example` | Librairie du Beffroi |
| Paris | Customer | `client.paris@shoploc.example` | |
| Paris | Merchant | `commercant.paris@shoploc.example` | Torréfaction du Canal |
| Lille | Association | `ASSOCIATION_ADMIN_EMAIL` of `.env` | Password: `ASSOCIATION_ADMIN_PASSWORD` of `.env`, to be changed at the first login (12 to 72 characters) |

Every demo account is active and its email is already verified. The people and businesses are fictitious:
there is no real personal data.

Log in through the gateway:

```bash
curl -X POST http://lille.shoploc.local:3000/api/users/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"client.lille@shoploc.example","password":"ShopLoc-Demo-2026"}'
```

### Demo stores and articles

| City | Store | Articles |
|---|---|---|
| Lille | Le Fournil des Flandres (Vieux-Lille) | Baguette tradition, Pain de campagne, Croissant au beurre, Tarte au sucre, Pain aux figues (**out of stock**) |
| Lille | L'Épicerie Verte (Wazemmes) | Pommes Jonagold, Endives de pleine terre, Bière blonde artisanale, Miel de Flandre (**1 item left**), Œufs fermiers |
| Lille | Librairie du Beffroi (Vieux-Lille) | Carnet de croquis A5, Guide de Lille, Roman « Brume sur la Deûle », Marque-page en cuir, Carte postale du Beffroi |
| Paris | Torréfaction du Canal | Café en grains Éthiopie, Café moulu de la maison |

All stores are active, with coordinates and opening hours, and all articles are published products with
stock. The article with a single item left is useful to show that two orders cannot buy the last item.

### Fixed ids

The ids never change, so tests and scripts can use them. They are shared between services: the id of a
demo merchant in `user-service` is the `ownerId` of their store in `store-service`.

Pattern: `00000000-0000-4000-8000-<city><type><number>`, with city `1` = Lille and `2` = Paris.

| Type | Ids | Example |
|---|---|---|
| `1` user | customer `…0001`, merchants `…0011`, `…0012`, `…0013` | Lille customer: `00000000-0000-4000-8000-110000000001` |
| `2` store | `…0001` to `…0003` (store `n` belongs to merchant `…001n`) | Le Fournil des Flandres: `00000000-0000-4000-8000-120000000001` |
| `3` article | store number, then article number | Pain aux figues (store 1, article 5): `00000000-0000-4000-8000-130000000015` |
| `4` opening hours | store number, then day (1 = Monday) | |

### Behaviour

- **Each city only gets its own data.** An instance loads the files of its `CITY` only, and each file refuses
  to run in another city. The default Compose file runs Lille; the optional Paris overlay starts instances
  with `CITY=paris` and the Paris demo overlay loads only Paris data. CI checks the stores and customer
  accounts in both directions: each city has its own demo stores and accepts its own customer, but not the
  other city's customer.
- **No duplicates.** Restarting the platform never adds rows: each row has a fixed id and is inserted only
  if it does not exist yet.
- **Changes made during a demo are kept** across restarts (orders, stock, edited articles). To get the
  initial demo data back, reset the database:

```bash
docker compose -f docker-compose.yml -f docker-compose.demo.yml down -v
docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d --wait
```
