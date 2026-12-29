# Architecture Decision Records

One entry per architecture decision of ShopLoc: context, options considered, decision, justification, consequences. This file is the reference for the decisions; the table of [ARCHITECTURE.md](ARCHITECTURE.md), section 5, only summarises it.

The decisions taken before 18 October 2026 are documented, with their context, alternatives and justifications, in the course architecture file [Dossier_Architecture_Technique_R2.pdf](Dossier_Architecture_Technique_R2.pdf) (in French). They are not rewritten here: section 1 lists them with the section of the file to read. Section 2 records in full the decisions that the file does not cover, or that the implementation changed.

Related documents: [ARCHITECTURE.md](ARCHITECTURE.md), [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), [DATA.md](DATA.md), [COMMUNICATION.md](COMMUNICATION.md).

## 1. Decisions of the course architecture file

| # | Decision | Alternatives and why they were not retained | Limits of the decision | Course file |
|---|---|---|---|---|
| ADR-01 | Microservices by business domain: `user-service`, `store-service`, `order-service`, `notification-analytics-service` | Monolith: the subject imposes microservices | More complex deployment, supervision and integration tests, more load for a small team | 1.1, 1.4, 2.3 |
| ADR-02 | One database per service, in one PostgreSQL instance | Shared database: tight coupling between services. One PostgreSQL instance per service: more resources | No foreign key between services: consistency is kept by rules (identifiers only, idempotent operations, order in steps with the cancellation of the previous step on failure, eventual consistency) | 1.3 |
| ADR-03 | One repository and one Maven project per service, no multi-module build and no shared parent POM | Monorepo and multi-module build: against the recommended "one repository per microservice", it ties the life cycle of all services together, and a shared parent must be published in a package registry | Some configuration (plugins, Sonar properties) is duplicated in each repository | 1.5, 2.1, 2.2 |
| ADR-04 | Docker Compose | Kubernetes: complexity and resources out of proportion for four services and a small team | No automatic scaling; to be re-evaluated in R4/R5 if it is needed | 2.5 |
| ADR-05 | GitHub, GitHub Actions, GitHub Container Registry | GitLab: GitHub was already known by the team, with CI and an image registry included and free CI minutes for public repositories. Jenkins: a server to maintain. Docker Hub: an extra account, while GHCR uses the rights of the repositories | American host. The free SonarCloud plan analyses only `develop` | 2.1, 2.3, 2.4 |

## 2. Decisions recorded in full

### ADR-06: One service instance per city, selected with `CITY`

- **Status**: implemented. Lille runs by default; the Paris instances are optional (`docker-compose.paris.yml`, GLOP-114) and the gateway does not route Paris yet. This is a deviation from the course file (1.3).
- **Context**: ShopLoc serves several cities, and the data of a city must never be visible from another city. The course file plans one instance of each service that selects the database of the city in a servlet filter, before the controllers.
- **Options considered**:
  1. One instance of each service that selects the database dynamically from the city (course file). Limit: a dynamic data source in every service, and each instance holds the credentials of the databases of every city.
  2. One instance of each service per city, configured with `CITY` and its own `DB_URL`. The code base, the gateway and the PostgreSQL instance stay shared.
  3. One complete stack per city. Set aside by the course file: the number of containers is multiplied by the number of cities, against eco-design, and operations get heavier.
  4. One database for all cities, with a `city` column. Not retained: the data of a city would sit in the same database as the data of the other cities.
- **Decision**: option 2.
- **Justification**: no dynamic data source in the code, and an instance only holds the credentials of the database of its own city. Each instance refuses the tokens whose `city` claim differs from its `CITY`.
- **Consequences**: the number of containers grows with the number of cities (each Java container is limited to 512 MB): this is the cost the course file wanted to avoid. Adding a city means adding a gateway block, the service instances and the databases. The `X-City` header sent by the gateway is not used. Moving to option 1 would be a change in each service; it has not been done.
- **Details**: [ARCHITECTURE.md](ARCHITECTURE.md), sections 3 and 6; [DATA.md](DATA.md), section 1.

### ADR-07: JWT signed with HS256 and a shared secret, checked locally

- **Status**: implemented. `user-service` issues the token; `user-service`, `store-service` and `order-service` check it.
- **Context**: each service must know who calls it and from which city. The course file (1.2) asks each service to check the token without calling `user-service` back.
- **Options considered**:
  1. Check each token by calling `user-service`. Not retained (course file 1.2): every request would depend on a call to `user-service`.
  2. A token signed with HS256 and a secret shared by the services (`JWT_SECRET`, at least 32 bytes), checked locally.
  3. An asymmetric signature (key pair), where only `user-service` holds the private key. Not implemented in the MVP; noted as a possible evolution.
- **Decision**: option 2.
- **Justification**: the signature, the expiry and the city are checked locally, with no call to another service. One secret, set in `.env`, is enough for every service.
- **Consequences**: any service that knows the secret can sign a token, not only `user-service`, and a leak of the secret affects all services. Changing `JWT_SECRET` invalidates every token already issued. Tokens expire after 15 minutes by default.
- **Details**: [COMMUNICATION.md](COMMUNICATION.md), section 2; [ARCHITECTURE.md](ARCHITECTURE.md), section 7.

### ADR-08: Synchronous REST rather than a message broker

- **Status**: implemented. No message broker.
- **Context**: the browser calls the services, and the services will call each other: `order-service` reserves the stock in `store-service`, and is planned to call `user-service` (loyalty points) and `notification-analytics-service` (notifications).
- **Options considered**:
  1. Synchronous REST/JSON: through the nginx gateway for the browser, through an internal API between services.
  2. Asynchronous messaging with a broker (RabbitMQ). Limit: an extra component to deploy and supervise.
- **Decision**: option 1 for the first version. The course file plans to re-evaluate a broker for the notifications in R4/R5, if the need justifies it.
- **Justification** (course file 1.2): standard, simple and well tooled (RGESN 1.9 and 3.3). The gateway gives the front end a single address, which also avoids CORS problems.
- **Consequences**: a caller depends on the availability of the service it calls at the time of the call, hence the timeout and the compensation of ADR-15. Without events, the notifications and the eventual consistency planned for loyalty points (course file 1.3) are not implemented.
- **Details**: [COMMUNICATION.md](COMMUNICATION.md), sections 1 and 6.

### ADR-09: Internal API with a shared key for service-to-service calls

- **Status**: implemented: `order-service` calls, `store-service` receives (stock reservation and release). The course file does not describe these calls.
- **Context**: `order-service` must reserve and release the stock of an order in `store-service`. These calls are made by a service, not by a user, and must not be reachable from a browser.
- **Options considered**:
  1. Routes under `/api/stores/{storeId}/articles/{articleId}/stock/reservations`, reserved to a token with the role `ORDER_SERVICE`. They still exist in `store-service`, but no token with this role is issued, so they cannot be used.
  2. A separate internal API under `/internal/**`, protected by the `X-Internal-Api-Key` header, which the gateway does not route.
- **Decision**: option 2.
- **Justification**: routes under `/internal/**` never accept a user token, and the gateway does not route `/internal`. The key is compared through a hash, so the comparison time does not depend on the key sent. The service refuses to start if the key is set but shorter than 32 bytes.
- **Consequences**: the key is a shared secret: whoever has it can reserve and release stock, and rotating it means restarting both services. With the current Compose file the service ports are published on the host, so the key is the only protection against a caller on the same machine.
- **Details**: [COMMUNICATION.md](COMMUNICATION.md), sections 5 and 7.

### ADR-10: Layered architecture for all services

- **Status**: applied: layers in `user-service`, `order-service` and, since GLOP-180, `store-service`. `notification-analytics-service` has no business code yet.
- **Context**: the course file does not describe a hexagonal architecture: it assumes a servlet filter, then a controller, and Spring Data JPA. The backend services were written by different people, so two styles coexisted until GLOP-180.
- **Options considered**:
  1. Layers: `controller` → `service` → `repository`.
  2. Features (packages by business area), used in `store-service` before GLOP-180 and still used in the front end. Limit: shared classes (security, exceptions) sit outside the features, and the organisation differed from the other services.
  3. Hexagonal architecture (ports and adapters), considered for `order-service` in a first version of GLOP-98. Set aside on 14 December 2026 to stay consistent with the course file and the other services (GLOP-171). The services are small, and its extra interfaces would have cost more time than they bring.
- **Decision**: layers for all the backend services. The front end keeps features (see [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), section 5).
- **Justification**: consistent with the course file and with `user-service`; simple to learn; a class is easy to find by its role; fits small services with few business concepts; the team prefers it.
- **Consequences**: `store-service` was converted in GLOP-180, after the MVP, in four small pull requests (images, catalogue, entities with repositories and DTOs, services with controllers). Each one only moved classes and changed imports, and was built and tested before the merge. The cost was moving 48 classes of a working service and changing the imports of many other files, with no new feature. In `store-service`, `ApiExceptionHandler` is in `controller` and not in `exception` as in the two other services: it handles the exceptions of the controllers and refers to them, so in `exception` it would create a cycle (`controller` → `service` → `exception` → `controller`). Guard rails: in `order-service`, a controller never calls a repository, `@Transactional` is on the service layer only, and `LayeredArchitectureTest` (ArchUnit) checks the direction of the calls on every build. `user-service` and `store-service` have no such test: their layers are kept by review only, and the absence of cycles in `store-service` was checked once, at the end of GLOP-180.
- **Details**: [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), sections 1, 3, 4, 6 and 7.

### ADR-11: No e-mail in the MVP

- **Status**: applied: no service sends e-mails.
- **Context**: the accounts have an `email_verified` column, and the merchant could be told by e-mail of the decision of the association (GLOP-154, optional). `notification-analytics-service` is only a skeleton.
- **Options considered**:
  1. Send e-mails in the MVP: verification of the address, decision on a merchant request. Limit: it needs `notification-analytics-service`, which is not built yet.
  2. No e-mail: the merchant sees the state of the request when logging in.
- **Decision**: option 2. The verification of the address and the notification by e-mail are out of the scope of the MVP (GLOP-129, GLOP-132).
- **Justification**: the merchant is not left without an answer: while the request is pending or refused, the login answers `403` `ACCOUNT_PENDING` with the status of the request and the reason of a refusal.
- **Consequences**: addresses are not verified: a merchant who registers has `email_verified = false`, and nothing sets it to `true`. The association account and the demo accounts are created with an address already verified. The notification of the decision by e-mail stays an optional task (GLOP-154).
- **Details**: [DATA.md](DATA.md), section 4.

### ADR-12: Collection itinerary computed locally, without an external service

- **Status**: decided, **not implemented** (GLOP-103 for the computation, GLOP-111 for the screen). The coordinates of the stores, which the computation needs, are implemented.
- **Context**: a customer can collect orders in several stores and needs the order of the visits.
- **Options considered**:
  1. An external mapping service. Limit: a call to a third party for each computation.
  2. A computation done by ShopLoc from the coordinates of the stores, without an external service.
- **Decision**: option 2, decided by the Product Owner (GLOP-94) as an accepted deviation from step 3 of the use case UC-CLI-07.
- **Justification**: eco-design: no call to an external service for the computation.
- **Consequences**: a store without coordinates stays visible but is left out of the itineraries. The decision covers the itinerary only: the front end already uses external services elsewhere, the OpenStreetMap tiles on the map of a store and the address search of the Géoplateforme (`data.geopf.fr`) when a merchant types an address.
- **Details**: README of `store-service` (store coordinates).

### ADR-13: Integration tests on a real PostgreSQL with Testcontainers

- **Status**: implemented in the services that have a database. This is a deviation from the course file (2.6), which planned the integration tests on the Compose stack, with Testcontainers as an alternative.
- **Context**: the tests must check the real schema and its constraints.
- **Options considered**:
  1. An in-memory database (H2 alone). Limit: it behaves differently from production.
  2. Integration tests on the Compose stack only. Limit: the whole platform must be started to test one service.
  3. A throwaway PostgreSQL 16 started by Testcontainers for the tests of each service, and end-to-end tests with Playwright on the Compose stack.
- **Decision**: option 3.
- **Justification**: the tests check the real schema and constraints (Flyway migrations, `CHECK` constraints), and a service can be tested without starting the platform.
- **Consequences**: Docker must be running to run `./mvnw verify`.
- **Details**: [DATA.md](DATA.md), sections 1 and 8; [RUN.md](RUN.md), section 8; [ARCHITECTURE.md](ARCHITECTURE.md), section 6.

### ADR-14: Optimistic locking for concurrent writes

- **Status**: implemented: `version` column on the main tables, and a transaction retry for the stock in `store-service`.
- **Context**: several requests can change the same row at the same time, for example two orders that want the last item of an article.
- **Options considered**:
  1. No control. Limit: the second update silently overwrites the first one.
  2. Explicit thread management in the code. Not used: Tomcat already runs each request in its own thread.
  3. Optimistic locking: a `version` column mapped with `@Version`, and a `409` answer when the row changed since it was read.
- **Decision**: option 3. For the stock, `store-service` also starts the transaction again from a fresh read, up to 5 attempts, with a short pause growing with each attempt.
- **Justification**: two simultaneous updates cannot silently overwrite each other. A stock reservation is all or nothing, and its lines are processed in the order of the article ids, so two orders that share articles do not block each other. Multi-thread tests check it (`OrderReservationConcurrencyTest`, `StockConcurrencyTest`).
- **Consequences**: a client that gets a `409` (`STALE_STORE_VERSION`, `STALE_ARTICLE_VERSION`, `STALE_STOCK_VERSION`, `CONCURRENT_UPDATE`) must read the data again and retry. The retry inside `store-service` is not a network retry.
- **Details**: [DATA.md](DATA.md), section 3; [COMMUNICATION.md](COMMUNICATION.md), sections 4 to 6.

### ADR-15: Timeout and compensation on the order → store call, no circuit breaker yet

- **Status**: implemented in `order-service`.
- **Context**: during a checkout, `order-service` calls `store-service` synchronously (ADR-08), and `store-service` can be down or slow.
- **Options considered**: timeout, compensation, network retry, circuit breaker, asynchronous messaging (limit of the last one: see ADR-08).
- **Decision**: a connection and a read timeout of 2 s on the calls to `store-service`, with a `503` `STORE_SERVICE_UNAVAILABLE` answer. When a step fails, the reservations already sent are released (compensation, course file 1.3). The reservation is idempotent per `orderId`. No network retry and no circuit breaker for now.
- **Justification**: `order-service` does not wait indefinitely for a `store-service` that is down or slow, and a failed checkout gives back the stock it reserved. The circuit breaker was not judged necessary for the first calls; it is to be reconsidered when `order-service` calls `store-service`, `user-service` and `notification-analytics-service`.
- **Consequences**: the release is tried once. After a timeout, the release can answer `404` before the delayed reservation reaches `store-service`, which then stays without an order. Both cases are to be covered by GLOP-99. `POST /api/orders` has no idempotency key yet (GLOP-108).
- **Details**: [COMMUNICATION.md](COMMUNICATION.md), sections 5 to 7.
