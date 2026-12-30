# Communication between services

How the parts of ShopLoc talk to each other, as implemented on the `develop` branches. The reasons for the main choices (synchronous REST, no messaging, JWT checked locally) are in section 1.2 of the course architecture file: [Dossier_Architecture_Technique_R2.pdf](Dossier_Architecture_Technique_R2.pdf) (in French). See also [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Overview

| Link | Style | State |
|---|---|---|
| Browser → gateway → services | Synchronous REST/JSON, JWT in the `Authorization` header | Implemented |
| `order-service` → `store-service` (stores and prices, stock reservation) | Synchronous REST/JSON: public routes for the stores and prices; internal API for the stock, key in `X-Internal-Api-Key` | Implemented (sections 5 and 6) |
| `order-service` → `user-service` (loyalty points) | Synchronous REST | Planned, not implemented |
| `order-service` → `notification-analytics-service` (notifications) | Synchronous REST | Planned, not implemented |
| Asynchronous events (message broker) | Not used | Postponed on purpose |

```mermaid
flowchart LR
    Browser["Browser"]
    GW["Gateway (nginx)"]
    US["user-service"]
    SS["store-service"]
    OS["order-service"]
    NS["notification-analytics-service"]
    Browser -->|"REST + JWT"| GW
    GW -->|"/api/users"| US
    GW -->|"/api/stores, /api/articles, /api/products"| SS
    GW -->|"/api/cart, /api/orders"| OS
    OS -->|"/internal/stock-reservations<br/>X-Internal-Api-Key"| SS
    OS -.->|"planned: loyalty points"| US
    OS -.->|"planned: notifications"| NS
    classDef planned stroke-dasharray: 5 5
```

Dashed arrows are designed but not implemented yet.

## 2. Authentication and city

### JWT

`user-service` issues a token at `POST /api/users/auth/login`:

- signed with **HS256** using a secret shared by the services (`JWT_SECRET`, at least 32 bytes, never committed);
- claims: `sub` (user id), `city`, `role`, `permissions`, `iat`, `exp` (15 minutes by default), and `pwd_change_required` (only when the user must change the password, see below);
- `user-service` and `store-service` verify the signature and the expiry **locally**, with no call to another service, and refuse (`401`) a token that is missing, expired, modified or issued for another city.

`order-service` makes the same local check, compares the `city` claim with `CITY`, and requires the role `CUSTOMER` on the cart and order routes. `notification-analytics-service` has no security layer yet, so it verifies nothing today.

**Password change at first login.** A password chosen by someone else only works for the first login. Today this concerns the association account created at start-up (and the association accounts that existed before migration `V3`). The login answer then contains `passwordChangeRequired: true` and a token with the claim `pwd_change_required`. `user-service` accepts this token only on `POST /api/users/me/password`: every other call gets `403` `PASSWORD_CHANGE_REQUIRED`. The password call answers `200` with a new, normal token, so the user does not log in again. `order-service` refuses a restricted token on all its routes with the same `403` `PASSWORD_CHANGE_REQUIRED` (GLOP-184). `store-service` does not read this claim yet: it treats the restricted token like any other valid token.

**Sequence on `develop`: login, then a merchant changes a stock.** The answers go back through the gateway (not drawn).

```mermaid
sequenceDiagram
    autonumber
    actor M as Merchant (browser)
    participant GW as Gateway (nginx)
    participant US as user-service
    participant DBU as user_lille
    participant SS as store-service
    participant DBS as store_lille
    M->>GW: POST /api/users/auth/login (email, password)
    Note over GW: city chosen from the host name (lille.shoploc.local)
    GW->>US: POST /api/users/auth/login
    US->>DBU: read the account
    alt wrong email or password
        US-->>M: 401 INVALID_CREDENTIALS
    else account pending or disabled
        US-->>M: 403 ACCOUNT_PENDING or ACCOUNT_DISABLED
    else account active
        US-->>M: 200 accessToken and passwordChangeRequired (JWT HS256 with sub, city, role, permissions, exp)
    end
    M->>GW: PUT /api/stores/{storeId}/articles/{articleId}/stock<br/>Authorization: Bearer JWT, body {availableQuantity, version}
    GW->>SS: same request
    Note over SS: checks signature, expiry and city of the token locally<br/>no call to user-service
    SS->>DBS: is the sub of the token the owner of the store?
    alt not the owner
        SS-->>M: 403
    else stock changed since it was read
        SS-->>M: 409 STALE_STOCK_VERSION
    else
        SS->>DBS: update the stock (version + 1)
        SS-->>M: 200 new stock and version
    end
```

### City

- The gateway chooses the service instance from the host name and sends an `X-City` header (it replaces any `X-City` sent by the client).
- **Login rate limit:** nginx accepts 5 requests per minute for each client address on `POST /api/users/auth/login`, with a burst of 5. The first 6 quick attempts pass; the next ones receive `429` from the gateway and `user-service` is not called. The front end shows "Trop de tentatives de connexion. Veuillez réessayer dans une minute.". The limit does not apply to the other routes.
- **No service reads `X-City` today.** Each instance knows its city through the `CITY` variable and refuses tokens whose `city` claim is different. The header is kept for later use.
- Each city has its own service instances (see [ARCHITECTURE.md](ARCHITECTURE.md), section 3).

## 3. Public APIs

Each service describes its API with OpenAPI. When a service runs, its documentation is at `/swagger-ui/index.html` and `/v3/api-docs` (`user-service`, `store-service` and `order-service`). The gateway does not route these paths, so open them on the service port (`8081` for `user-service`, `8080` for `store-service`, `8082` for `order-service`) in local development. `notification-analytics-service` has no API description yet.

### user-service (`/api/users`)

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/users/merchants` | public | Merchant registration (creates a pending request) |
| `POST /api/users/auth/login` | public | Login, returns the JWT and `passwordChangeRequired` |
| `POST /api/users/me/password` | logged-in user (also with the restricted token) | Change the password (`currentPassword`, `newPassword`); returns a new token |
| `GET /api/users/merchant-requests` | `VALIDATE_MERCHANTS` | List requests (filter by status, paginated) |
| `GET /api/users/merchant-requests/{id}` | `VALIDATE_MERCHANTS` | Request detail |
| `POST /api/users/merchant-requests/{id}/accept` | `VALIDATE_MERCHANTS` | Accept: the merchant account becomes active |
| `POST /api/users/merchant-requests/{id}/reject` | `VALIDATE_MERCHANTS` | Refuse, with a reason |

### store-service (`/api/stores`, `/api/articles`, `/api/products`)

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/products` | public | Paginated catalogue of published articles of active stores |
| `GET /api/stores/{id}` | public | Public page of a store |
| `GET /api/articles/{articleId}/images/{imageId}` | public | Download an article image |
| `GET /api/stores/{id}/opening-hours` | public | Opening hours of a store (the whole week) |
| `PUT /api/stores/{id}/opening-hours` | merchant (owner) | Replace the whole week (at most 4 ranges per day, 28 per week) |
| `POST /api/stores`, `GET /api/stores/mine`, `PUT /api/stores/{id}` | merchant (owner) | Create, read and update the store profile |
| `POST`, `PUT`, `GET /api/stores/{storeId}/articles…` | merchant (owner) | Manage articles |
| `GET`, `PUT /api/stores/{storeId}/articles/{articleId}/stock` | read: public, write: owner | Read and set the stock |
| `POST`, `DELETE …/articles/{articleId}/images…` | merchant (owner) | Upload and delete images |

The full list, with request and response fields, is in the README of each service and in its OpenAPI document.

### order-service (`/api/orders`, `/api/cart`)

Described in the README of `order-service`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/orders` | customer | Turn the cart into one order per store; prices and totals are read from `store-service`, never from the request. Only the payment mode `ON_SITE` is accepted (`422` otherwise) |
| `GET /api/cart`, `POST /api/cart/items`, `PUT` and `DELETE /api/cart/items/{articleId}` | customer | Read and change the cart of the customer of the token |

The gateway routes both `/api/cart` and `/api/orders` to `order-service` (GLOP-183).

## 4. Errors

`user-service`, `store-service` and `order-service` answer errors with the standard `application/problem+json` format and an extra `code` field that clients can test:

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Not enough stock for 1 article(s): nothing was reserved",
  "instance": "/internal/stock-reservations",
  "code": "INSUFFICIENT_STOCK"
}
```

| Status | Meaning | Examples of `code` |
|---|---|---|
| `400` | Invalid request | `VALIDATION_ERROR` (with the list of fields), `INVALID_BODY`, `INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED` |
| `401` | No valid token or key | `UNAUTHORIZED` |
| `403` | Not allowed | `FORBIDDEN`, `ACCOUNT_PENDING`, `ACCOUNT_DISABLED`, `PASSWORD_CHANGE_REQUIRED` |
| `404` | Not found | `STORE_NOT_FOUND`, `ARTICLE_NOT_FOUND`, `MERCHANT_REQUEST_NOT_FOUND` |
| `409` | Conflict with the current state | `EMAIL_ALREADY_EXISTS`, `STALE_STORE_VERSION`, `STALE_ARTICLE_VERSION`, `INSUFFICIENT_STOCK`, `CONCURRENT_UPDATE` |
| `413`, `415` | Image too large, wrong type | `IMAGE_TOO_LARGE`, `UNSUPPORTED_IMAGE_TYPE` |

## 5. Internal API: stock reservation

The only service-to-service contract implemented today. It lets `order-service` reserve the stock of an order in `store-service`.

**Protection.** Routes under `/internal/**` accept only the `X-Internal-Api-Key` header, never a user token. The key (`INTERNAL_API_KEY`, at least 32 bytes) is shared by `order-service` and `store-service`; the service refuses to start if the key is set but too short, and answers `401` to every internal call if no key is set. The key is compared through a hash, so the comparison time does not depend on the key sent. The gateway does not route `/internal`. With the current Compose file the service ports are also published on the host (see [ARCHITECTURE.md](ARCHITECTURE.md), section 3), so the key is the only protection against a caller on the same machine.

| Call | Purpose | Success | Main errors |
|---|---|---|---|
| `POST /internal/stock-reservations` with `{orderId, lines: [{articleId, quantity}]}` | Reserve every line of an order, all or nothing | `201` (created) or `200` (same call replayed: existing reservations, stock unchanged) | `400` invalid lines or duplicate article, `404` unknown article, `409` `INSUFFICIENT_STOCK` (the body lists the articles with the quantity requested and available), `NOT_A_PRODUCT`, `RESERVATION_MISMATCH`, `STALE_STOCK_VERSION` |
| `POST /internal/stock-reservations/{orderId}/release` | Cancel the order: the quantities go back on sale | `200` (also when already released) | `404` `RESERVATION_NOT_FOUND`, `409` `INVALID_RESERVATION_STATE` (already picked up) |

Rules that make the calls safe to repeat or run at the same time:

- **Idempotence.** The `orderId` is generated by `order-service` before the call. Replaying the same `orderId` with the same lines returns the existing reservations and changes nothing. A reservation is unique per `(order, article)`.
- **All or nothing.** If one line cannot be reserved, nothing is reserved.
- **No deadlock.** The lines are processed in the order of the article ids, so two orders that share articles do not block each other.
- **Concurrent writes.** The stock has a `version`. When another transaction changes the same stock, the transaction is started again (see section 6).

**Sequence of a checkout in `order-service`.** It is the caller of the internal API above. The answers to the customer go back through the gateway (not drawn).

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant GW as Gateway (nginx)
    participant OS as order-service
    participant DBO as order_lille
    participant SS as store-service
    participant DBS as store_lille
    C->>GW: POST /api/orders (Bearer JWT, pick-up slot per store, payment mode)
    GW->>OS: same request
    Note over OS: checks the token locally<br/>signature, expiry, city, role CUSTOMER<br/>payment mode ON_SITE only (422 otherwise)
    OS->>DBO: read the cart
    loop each store of the cart
        OS->>SS: GET /api/stores/{id} and GET /api/products?storeId={id} (public, no token)
        SS-->>OS: store, published articles and prices
    end
    Note over OS: one order per store, orderId generated before the reservation<br/>totals computed here, never sent by the client
    loop each order
        OS->>SS: POST /internal/stock-reservations {orderId, lines}<br/>X-Internal-Api-Key, timeout 2 s
        SS->>DBS: reserve all the lines or none
        SS-->>OS: 201, or 409 INSUFFICIENT_STOCK
    end
    alt every reservation succeeded
        OS->>DBO: save the orders and empty the cart (one transaction)
        OS-->>C: 201 orders CONFIRMED, payment TO_PAY, pick-up code
    else a reservation failed, store-service is down or slower than 2 s, or the save failed
        loop each order already sent to store-service
            OS->>SS: POST /internal/stock-reservations/{orderId}/release
            SS->>DBS: quantities back on sale
        end
        OS-->>C: 409 (for example INSUFFICIENT_STOCK) or 503 STORE_SERVICE_UNAVAILABLE
    end
```

`store-service` also keeps three older routes under `/api/stores/{storeId}/articles/{articleId}/stock/reservations`, reserved to a token with the role `ORDER_SERVICE`. No token with this role is issued, so they cannot be used; `order-service` calls the internal API above.

### Automated consumed-contract checks (GLOP-194)

The checks cover the four calls made by `StoreServiceClient`, not every endpoint of store-service:

| Call | Fields or results consumed | Authentication |
|---|---|---|
| `GET /api/stores/{id}` | `id`, `name`; `404` means an unknown or disabled store | Public, no JWT or internal key sent |
| `GET /api/products?storeId={id}&page={page}&size=100` | `content[].id`, `name`, `priceCents` (integer cents), `type` (`PRODUCT` / `SERVICE`), `inStock`; another page is read when the current one contains 100 articles | Public, no JWT or internal key sent |
| `POST /internal/stock-reservations` | Request `{orderId, lines: [{articleId, quantity}]}`; `200` / `201` are success. `409 INSUFFICIENT_STOCK` and `404 ARTICLE_NOT_FOUND` use `articles[].articleId` | `X-Internal-Api-Key`, never the customer's JWT |
| `POST /internal/stock-reservations/{orderId}/release` | No body; `200` is success and `404 RESERVATION_NOT_FOUND` is ignored | `X-Internal-Api-Key`, never the customer's JWT |

Other reservation/release failures, invalid requests, unreadable error bodies, server errors and network
failures become `STORE_SERVICE_UNAVAILABLE` in order-service. Catalogue prices that are missing, zero or
negative are also refused. The connection and read timeout remains 2 seconds; these checks do not add
network retry or a circuit breaker.

`OrderServiceContractTest` in store-service runs its real MVC controllers, JSON serialization, validation
and security with mocked storage services (no database). It checks the relevant OpenAPI schemas and writes
`target/contracts/store-service.json`, containing the OpenAPI document and actual HTTP responses. It also
checks that a valid user JWT cannot replace the internal key, and that the key does not open merchant routes.
The existing PostgreSQL integration tests check reservation persistence, replay and all-or-nothing stock updates.

In order-service, `StoreServiceClientTest` checks requests and failures, while `StoreServiceContractTest`
replays the provider export and compares the consumed schemas with a reviewed, checked-in baseline.
Removed paths, methods, response codes or consumed fields, changed field types, newly required inputs and
changed authentication fail the control. Unused response fields and optional query parameters may be added.
The check is intentionally limited to the consumed contract, not a general comparison of all OpenAPI endpoints.

Both repositories run the tests through Maven in CI. The separate order-service `contracts` job checks out
store-service `develop`, regenerates its export and passes it to the consumer tests with `-DstoreServiceContract`.
An unreadable supplied export fails instead of falling back to the baseline.
The cross-repository comparison runs in the order-service CI only: an incompatible change that passes
store-service's own provider tests can be merged there and is detected at the next order-service run.
The baseline must only be regenerated after
reviewing an intentional contract change with both services.

## 6. Resilience

| Mechanism | State | Details |
|---|---|---|
| **Idempotence** | Implemented | Stock reservation and release can be replayed safely (section 5). Checkout in `order-service` is planned to use an idempotency key (database schema is ready); `order-service` does not use it yet (GLOP-108) |
| **Retry** | Implemented, inside `store-service` | On a concurrent stock update, the transaction restarts from a fresh read, up to 5 attempts, with a short pause growing with each attempt (10 ms × attempt number). Not a network retry |
| **Compensation (saga)** | Implemented in `order-service` for the stock | The course file plans an order in steps (reserve the stock, pay, confirm) with the cancellation of the previous step on failure. `release` is the compensation of the reservation. In `order-service`, each order makes one reservation call; if a later reservation, the save or the cart clear fails, the stock already reserved is released. The release is tried once (durable retry: GLOP-99). The payment step is not implemented: only payment at the store (`ON_SITE`) is accepted, so an order is created `CONFIRMED` with the payment `TO_PAY` |
| **Eventual consistency** | Designed | If adding loyalty points fails, the order stays valid and the operation is replayed later. Not implemented |
| **Health checks** | Implemented | Spring Actuator `/actuator/health` on every service; Compose waits for the databases and the services to be healthy before starting the gateway |
| **Timeout** | Implemented in `order-service` | The calls of `order-service` to `store-service` have a connection and a read timeout of 2 s (`shoploc.store-service.timeout`); when `store-service` is down or too slow, `order-service` answers `503` `STORE_SERVICE_UNAVAILABLE` |
| **Circuit breaker** | **Not implemented** | It was not judged necessary for the first calls; to be reconsidered when `order-service` calls `store-service`, `user-service` and `notification-analytics-service` (GLOP-99) |
| **Asynchronous messaging** | Not used | A broker (RabbitMQ) adds a component to deploy and supervise. The course file postpones it until notifications need it |

The browser client (`shoploc-frontend`) attaches the token to `/api` calls, disables cookies and caching, and on a `401` clears the session and goes back to the login page. It has no timeout or retry.

## 7. Known limits

- The order flow is implemented up to the creation of the orders and the stock reservation; payment, points and notifications are not. Limits of the checkout: the release is tried once; after a timeout, the release can answer `404` before the delayed reservation reaches `store-service`, which then stays without an order (both to be covered by GLOP-99); `POST /api/orders` has no idempotency key yet (GLOP-108). The gateway routes `/api/cart`, but the order screens of the front end are still a prototype and do not call this API yet.
- No circuit breaker or network retry between services yet. The only timeout is the one of `order-service` on its calls to `store-service`.
- `notification-analytics-service` verifies no token.
- The internal key is a shared secret: whoever has it can reserve and release stock. Rotating it means restarting both services.
- The `X-City` header is sent by the gateway but not used by the services.
- The login limit counts the address seen by nginx and counts successful logins too; behind Docker Desktop or a shared proxy, users may share one address.
- The service ports are published by Compose, so the gateway can be bypassed locally.