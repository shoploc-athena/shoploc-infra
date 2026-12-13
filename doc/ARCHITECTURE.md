# ShopLoc architecture

This document describes the architecture of ShopLoc as it is **today** on the `develop` branches. The reasons behind the choices (alternatives, trade-offs) are in the architecture file delivered in the GLOP course: [Dossier_Architecture_Technique_R2.pdf](Dossier_Architecture_Technique_R2.pdf) (in French, dated 18 October 2026; extract with the architecture and tool choices only, sections 1 and 2). Those sections play the role of the Architecture Decision Records, so they are not repeated here.

Related documents: [COMMUNICATION.md](COMMUNICATION.md), [DATA.md](DATA.md), [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), [RUN.md](RUN.md).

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
    OS -.->|"planned: reserve stock<br/>/internal + X-Internal-Api-Key"| SS
    OS -.->|"planned: loyalty points"| US
    OS -.->|"planned: notifications"| NS
    classDef partial stroke-dasharray: 5 5
    classDef planned stroke-dasharray: 5 5,color:#666
```

| Service | Responsibility | Owns | State on `develop` |
|---|---|---|---|
| `user-service` | Accounts, JWT authentication, roles and permissions, merchant registration and its validation by the association, first association account | `user_<city>` database | Implemented: registration, login, merchant request list/detail/accept/reject |
| `store-service` | Stores, articles (products and services), stock, article images, public catalogue, favourites | `store_<city>` database, image volume | Implemented: store profile, articles, stock, images, public catalogue, demo data, internal stock reservation API. Favourites: not yet |
| `order-service` | Carts, click & collect orders, payment, pick-up, payouts | `order_<city>` database | **Database schema only** (Flyway V1, Testcontainers tests). No REST API yet |
| `notification-analytics-service` | Notifications and statistics | none yet | **Skeleton**: Spring Boot project with the health endpoint |
| `shoploc-frontend` | React application (PWA) and nginx gateway | none | Implemented: login, merchant registration, association review screens and admin area, merchant store profile and articles, public catalogue |
| `shoploc-infra` | Docker Compose, database initialisation, end-to-end tests, documentation | none | Implemented |

Not built: `partner-mock`, Stripe integration, Grafana.

## 3. Gateway and cities

The nginx of the frontend container is the single entry point. It decides the city from the **host name** (for example `lille.shoploc.local`), replaces any `X-City` header sent by the client, and routes each prefix to a service:

| Prefix | Service |
|---|---|
| `/api/users` | `user-service` |
| `/api/stores`, `/api/articles`, `/api/products` | `store-service` |
| `/api/orders` | `order-service` |
| `/internal` | not routed: service-to-service calls only |

An unknown host gets a 404 and never reaches a service. Each service also checks the `city` claim of the JWT, so a token from one city is refused by another.

Today only Lille is deployed in `docker-compose.yml`. Adding a city means adding a gateway block, the service instances and the databases (`db/init-db.sh`), without changing the code. Paris demo data exists in `store-service` but no Paris instance runs yet.

## 4. Communication in short

- Synchronous REST/JSON between the browser and the services through the gateway.
- JWT (HS256, secret shared by the services) issued by `user-service` and verified locally by each service, with no call back to `user-service`.
- Service-to-service calls use a separate internal API protected by the `X-Internal-Api-Key` header, which the gateway does not expose. Only the receiving side (`store-service`) exists today.
- No asynchronous messaging: it was postponed on purpose (extra component to deploy and run).

Details, contracts and resilience: [COMMUNICATION.md](COMMUNICATION.md).

## 5. Decisions and where to find the reasons

| Decision | Alternatives considered | Reasons in the course file |
|---|---|---|
| Microservices by business domain | Monolith | 1.1 |
| One database per service, one PostgreSQL instance | Shared database, one instance per service | 1.3 |
| One stack per platform, city chosen by the gateway | One complete stack per city | 1.3 |
| REST/JSON, nginx gateway, local JWT check | Messaging (RabbitMQ), checking tokens through `user-service` | 1.2 |
| One repository per service, no shared Maven parent | Monorepo, multi-module build | 1.5, 2.1, 2.2 |
| Docker Compose | Kubernetes | 2.5 |
| GitHub, GitHub Actions, GHCR | GitLab, Jenkins, Docker Hub | 2.1, 2.4, 2.3 |

## 6. Differences with the course file

The file was written on 18 October 2026. Since then:

- `user-service` and most of `store-service` are implemented, `order-service` only has its schema, `notification-analytics-service` is a skeleton.
- Integration tests with a database use **Testcontainers** (a throwaway PostgreSQL), which the file had set aside. End-to-end tests run on the Compose stack with Playwright (the file said the choice was still to be confirmed).
- `docker-compose.yml` now starts the database, `user-service`, `store-service`, `order-service`, `notification-analytics-service` and the frontend, from the images published on GHCR (the file describes `store-service` and the frontend only, built from neighbouring repositories).
- The gateway routes `/api/users`, `/api/stores`, `/api/articles`, `/api/products` and `/api/orders`, and sets the city from the host name.
- Service-to-service calls use an internal API key, not described in the file.
- Not done yet: `partner-mock`, Stripe, Grafana, asynchronous events, the order → user and order → notification calls.

## 7. Known limits

- A customer cannot place an order yet: the order API and the order → store stock reservation call are not implemented.
- No timeout or circuit breaker on service-to-service calls yet, because no service calls another one yet. `store-service` retries its own concurrent stock updates.
- The JWT secret is shared by all services: a leak affects all of them. A key pair (asymmetric signature) would avoid it and is a possible evolution.