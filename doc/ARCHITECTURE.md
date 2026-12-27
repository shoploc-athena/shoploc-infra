# ShopLoc architecture

This document describes the architecture of ShopLoc as it is **today** on the `develop` branches. The reasons behind the choices (alternatives, trade-offs) are in the architecture file delivered in the GLOP course: [Dossier_Architecture_Technique_R2.pdf](Dossier_Architecture_Technique_R2.pdf) (in French, dated 18 October 2026). Its sections 1 and 2 (architecture and tool choices) are not repeated here. The decisions, with their alternatives and limits, are recorded in [ADR.md](ADR.md), which refers to the course file when it already covers a decision.

Related documents: [ADR.md](ADR.md), [COMMUNICATION.md](COMMUNICATION.md), [DATA.md](DATA.md), [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), [RUN.md](RUN.md).

## 1. Context

ShopLoc is a local commerce platform with click & collect, for several cities. Four kinds of users: customers, merchants, the city hall (admin) and the merchants' association (super admin).

```mermaid
flowchart LR
    Customer["Customer<br/>buys, picks up, earns points"]
    Merchant["Merchant<br/>catalogue, stock, orders"]
    CityHall["City hall<br/>VFP benefits, reports"]
    Assoc["Merchants' association<br/>validates merchants"]
    ShopLoc(["ShopLoc platform"])
    Stripe["Stripe<br/>online payment, test mode"]:::planned
    Mock["partner-mock<br/>simulated partners"]:::planned
    Customer -->|web| ShopLoc
    Merchant -->|web| ShopLoc
    CityHall -->|web| ShopLoc
    Assoc -->|web| ShopLoc
    ShopLoc -.->|payments| Stripe
    ShopLoc -.->|partner interface| Mock
    classDef planned stroke-dasharray: 5 5,color:#666
```

Dashed elements are designed but not implemented yet.

## 2. Services and their state

```mermaid
flowchart LR
    Browser["Browser<br/>React PWA"]
    subgraph FE["frontend container (nginx)"]
        Static["Static files"]
        GW["Gateway<br/>routes /api/* and sets X-City"]
    end
    US["user-service<br/>accounts, auth, merchant requests"]
    SS["store-service<br/>stores, articles, stock, images"]
    OS["order-service<br/>carts, orders"]:::partial
    NS["notification-analytics-service"]:::planned
    subgraph PG["PostgreSQL: one instance, one database per service and city"]
        DBU[("user_lille")]
        DBS[("store_lille")]
        DBO[("order_lille")]
    end
    Browser --> Static
    Browser --> GW
    GW --> US
    GW --> SS
    GW --> OS
    US --> DBU
    SS --> DBS
    OS --> DBO
    OS -->|"reserve and release stock<br/>/internal + X-Internal-Api-Key"| SS
    OS -.->|"planned: loyalty points"| US
    OS -.->|"planned: notifications"| NS
    classDef partial stroke-dasharray: 5 5
    classDef planned stroke-dasharray: 5 5,color:#666
```

| Service | Responsibility | Owns | State on `develop` |
|---|---|---|---|
| `user-service` | Accounts, JWT authentication, roles and permissions, merchant registration and its validation by the association, first association account, password change | `user_<city>` database | Implemented: registration, login, password change (required at the first login of the association account), merchant request list/detail/accept/reject |
| `store-service` | Stores, articles (products and services), stock, article images, public catalogue, favourites | `store_<city>` database, image volume | Implemented: store profile, opening hours, articles, stock, images, public catalogue, demo data, internal stock reservation API. Favourites: not yet |
| `order-service` | Carts, click & collect orders, payment, pick-up, payouts | `order_<city>` database | Implemented: cart, creation of one order per store with the stock reserved in `store-service`, JWT check. Only payment at the store (`ON_SITE`) is accepted. Online payment, preparation, pick-up and payouts: not yet |
| `notification-analytics-service` | Notifications and statistics | none yet | **Skeleton**: Spring Boot project with the health endpoint |
| `shoploc-frontend` | React application (PWA) and nginx gateway | none | Implemented: login and password change, merchant registration, association review screens and admin area, merchant store profile (address suggestions, map, opening hours) and articles (stock, image upload), public catalogue |
| `shoploc-infra` | Docker Compose, database initialisation, end-to-end tests, documentation | none | Implemented |

Not built: `partner-mock`, Stripe integration, Grafana.

## 3. Gateway and cities

### Gateway

The nginx of the frontend container is the entry point **for browsers**. It decides the city from the **host name** (for example `lille.shoploc.local`), replaces any `X-City` header sent by the client, and routes each prefix to a service:

| Prefix | Service |
|---|---|
| `/api/users` | `user-service` |
| `/api/stores`, `/api/articles`, `/api/products` | `store-service` |
| `/api/cart`, `/api/orders` | `order-service` |
| `/internal` | not routed: service-to-service calls only |

An unknown host gets a 404 and never reaches a service. The login route (`POST /api/users/auth/login`) is limited by nginx to 5 attempts per minute for each client address, with a burst of 5: the first 6 quick attempts pass, the next ones get a `429` without calling `user-service` (GLOP-153). The other routes are not limited. nginx counts the address it sees, so on Docker Desktop all browsers of the machine may share one address. Services do not read the `X-City` header: `user-service`, `store-service` and `order-service` check the `city` claim of the JWT against their own `CITY` (see below), while `notification-analytics-service` does not verify tokens yet.

**The gateway is not the only way in with the current Compose file.** For local development and debugging, `docker-compose.yml` also publishes the port of every service on the host: `8080` (`store-service`), `8081` (`user-service`), `8082` (`order-service`), `8083` (`notification-analytics-service`), next to `3000` for the frontend. A caller on the host can therefore reach a service without nginx, including the `/internal` routes of `store-service`, which are protected only by the `X-Internal-Api-Key` header. In a deployment, only the frontend port should be published (see the known limits).

### Cities

The course file (section 1.3) describes **one instance of each service** that selects the database dynamically from the city (a servlet filter before the controllers). The implemented version differs: it runs **one instance of each service per city**.

- Each instance is configured for one city with `CITY` and its own `DB_URL` (for example `store-service-lille`, with `CITY=lille` and the database `store_lille`).
- The gateway chooses the instance from the host name.
- `user-service`, `store-service` and `order-service` check the `city` claim of the JWT against their own `CITY`, so a token of another city is refused. `notification-analytics-service` has no security layer yet and verifies no token (see section 4).
- The code base is the same for all cities and the PostgreSQL instance is shared (one database and one user per service and city).

Trade-off of this choice:

- **Simpler and more isolated**: no dynamic data source in the code, and an instance only holds the credentials of the database of its own city.
- **More containers**: their number grows with the number of cities (each Java container is limited to 512 MB). This is the cost the course file wanted to avoid, which is why it preferred one instance with several databases.

Moving to the dynamic selection of the course file would be a change in each service. It has not been done.

The default `docker-compose.yml` starts Lille. An optional `docker-compose.paris.yml` overlay starts the Paris
service instances and databases; `docker-compose.paris.demo.yml` enables Paris demo data. The separate
`docker-compose.demo.yml` overlay enables Lille demo data. The gateway
still routes Lille only, so the Paris services are available directly on localhost ports 8084–8086 until a
separate frontend change adds Paris routing.

## 4. Communication in short

- Synchronous REST/JSON between the browser and the services through the gateway.
- JWT (HS256, secret shared by the services) issued by `user-service`. `user-service`, `store-service` and `order-service` verify it locally, without calling back `user-service`. `notification-analytics-service` does not verify tokens yet, because it is still a skeleton.
- Service-to-service calls use a separate internal API protected by the `X-Internal-Api-Key` header, which the gateway does not route. Today the only such call is `order-service` → `store-service` (stock reservation and release).
- No asynchronous messaging: it was postponed on purpose (extra component to deploy and run).

Details, contracts and resilience: [COMMUNICATION.md](COMMUNICATION.md), with two sequence diagrams: login and local check of the token (section 2), checkout with the stock reservation (section 5).

## 5. Decisions and where to find the reasons

[ADR.md](ADR.md) is the reference for the decisions; this table only summarises it.

| Decision | Alternatives considered | Reasons in the course file | Entry |
|---|---|---|---|
| Microservices by business domain | Monolith | 1.1 | ADR-01 |
| One database per service, one PostgreSQL instance | Shared database, one instance per service | 1.3 | ADR-02 |
| Multi-city: one database per service and city, one gateway | One complete stack per city, one database for all cities | 1.3 (implemented with one service instance per city, see section 3) | ADR-06 |
| REST/JSON, nginx gateway, local JWT check | Messaging (RabbitMQ), checking tokens through `user-service` | 1.2 | ADR-07, ADR-08 |
| Internal API with a shared key between services | Routes reserved to a token with the role `ORDER_SERVICE` | Not in the course file | ADR-09 |
| Layered architecture for all services | Features, hexagonal architecture (considered for `order-service`) | Not in the course file | ADR-10 |
| One repository per service, no shared Maven parent | Monorepo, multi-module build | 1.5, 2.1, 2.2 | ADR-03 |
| Docker Compose | Kubernetes | 2.5 | ADR-04 |
| GitHub, GitHub Actions, GHCR | GitLab, Jenkins, Docker Hub | 2.1, 2.4, 2.3 | ADR-05 |

The other entries of [ADR.md](ADR.md) cover no e-mail in the MVP (ADR-11), the local itinerary (ADR-12), Testcontainers (ADR-13), optimistic locking (ADR-14) and the timeout and compensation of the order → store call (ADR-15).

### Techniques considered and not used

| Technique | Decision | Reason |
|---|---|---|
| WebSocket / raw sockets | Not used in the MVP | No real-time need: clients ask for data over REST. Notifications are not implemented yet, so there is nothing to push. To be reconsidered when `notification-analytics-service` is built (WebSocket or server-sent events) |
| Server-side templating (Thymeleaf, JSP) | Not used | The interface is a React application calling REST APIs. Pages generated by the services would duplicate the interface and break the separation between front end and services |
| Hand-written servlets | Not used | Spring MVC already runs on the servlet API. A servlet filter is written only where needed (`InternalApiKeyFilter`) |
| Explicit thread management | Not used in production code | Tomcat runs each request in its own thread. Concurrent access to the stock is handled by optimistic locking and a transaction retry (see [COMMUNICATION.md](COMMUNICATION.md), section 6), and checked by multi-thread tests (`OrderReservationConcurrencyTest`, `StockConcurrencyTest`) |

## 6. Differences with the course file

The file was written on 18 October 2026. Since then:

- `user-service`, most of `store-service` and the cart and checkout of `order-service` are implemented, `notification-analytics-service` is a skeleton.
- **Cities**: one instance of each service per city, instead of one instance selecting the database dynamically (see section 3).
- Integration tests with a database use **Testcontainers** (a throwaway PostgreSQL), which the file had set aside. End-to-end tests run on the Compose stack with Playwright (the file said the choice was still to be confirmed).
- `docker-compose.yml` now starts the database, `user-service`, `store-service`, `order-service`, `notification-analytics-service` and the frontend, from the images published on GHCR (the file describes `store-service` and the frontend only, built from neighbouring repositories).
- The gateway routes `/api/users`, `/api/stores`, `/api/articles`, `/api/products`, `/api/cart` and `/api/orders`, and sets the city from the host name. It limits login attempts (5 per minute per address, burst 5, then `429`).
- Service-to-service calls use an internal API key, not described in the file.
- Not done yet: `partner-mock`, Stripe, Grafana, asynchronous events, the order → user and order → notification calls.

## 7. Known limits

- A customer cannot place an order from the application yet: the gateway routes `/api/cart` and `/api/orders` (GLOP-183), but the order screens of the front end are a prototype (`/prototype/commande`) that does not call this API.
- `notification-analytics-service` has no authentication yet.
- The service ports are published by `docker-compose.yml`, so the gateway can be bypassed on a machine that runs the stack. Only the frontend port should be published outside local development.
- No circuit breaker and no network retry on service-to-service calls. `order-service` sets a connection and a read timeout of 2 s on its calls to `store-service`. `store-service` retries its own concurrent stock updates.
- The JWT secret is shared by all services: a leak affects all of them. A key pair (asymmetric signature) would avoid it and is a possible evolution.
- The number of containers grows with the number of cities (section 3).