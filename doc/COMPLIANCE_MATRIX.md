# Grading criteria and evidence

Related documents: [ARCHITECTURE.md](ARCHITECTURE.md), [ADR.md](ADR.md), [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md), [DATA.md](DATA.md), [COMMUNICATION.md](COMMUNICATION.md), [RUN.md](RUN.md).

This page links each criterion of the grading grid to the documents, the code or tests and the CI results that support it. It is a snapshot of `develop` on **27 December 2026**: section 1 gives the commit of each repository, and the code links below point to these commits. Open pull requests are not counted as evidence.

Status words used on this page:

- **Delivered**: on `develop` and covered by tests that pass in CI.
- **Partial**: part of it is on `develop`; the missing part is named.
- **Deferred**: decided or planned, not built.

## 1. Versions checked

| Repository | `develop` commit | Date | CI on this commit | Image |
|---|---|---|---|---|
| `shoploc-infra` | [`c32dfe6`](https://github.com/shoploc-athena/shoploc-infra/commit/c32dfe6) | 21 Dec 2026 | [build](https://github.com/shoploc-athena/shoploc-infra/actions/runs/50876915338/job/157038109805) (Compose files, database initialisation), [e2e](https://github.com/shoploc-athena/shoploc-infra/actions/runs/50876915338/job/157038496788) (4 Playwright tests), [paris](https://github.com/shoploc-athena/shoploc-infra/actions/runs/50876915338/job/157038496842) | none |
| `user-service` | [`704cb78`](https://github.com/shoploc-athena/user-service/commit/704cb78) | 21 Dec 2026 | [build](https://github.com/shoploc-athena/user-service/actions/runs/50812477721/job/156813850420): 158 tests | `sha-704cb78` ([docker](https://github.com/shoploc-athena/user-service/actions/runs/50812477721/job/156815056072)) |
| `store-service` | [`8c24f58`](https://github.com/shoploc-athena/store-service/commit/8c24f58) | 27 Dec 2026 | [build](https://github.com/shoploc-athena/store-service/actions/runs/52117300363/job/161153783258): 228 tests | `sha-8c24f58` ([docker](https://github.com/shoploc-athena/store-service/actions/runs/52117300363/job/161154569138)) |
| `order-service` | [`8e4ad75`](https://github.com/shoploc-athena/order-service/commit/8e4ad75) | 23 Dec 2026 | [build](https://github.com/shoploc-athena/order-service/actions/runs/51349602765/job/158641527393): 174 tests | `sha-8e4ad75` ([docker](https://github.com/shoploc-athena/order-service/actions/runs/51349602765/job/158642704542)) |
| `notification-analytics-service` | [`5542717`](https://github.com/shoploc-athena/notification-analytics-service/commit/5542717) | 15 Dec 2026 | [build](https://github.com/shoploc-athena/notification-analytics-service/actions/runs/49542561866/job/152535330736): 1 test | `sha-5542717` ([docker](https://github.com/shoploc-athena/notification-analytics-service/actions/runs/49542561866/job/152535838595)) |
| `shoploc-frontend` | [`7a99c77`](https://github.com/shoploc-athena/shoploc-frontend/commit/7a99c77) | 23 Dec 2026 | [build](https://github.com/shoploc-athena/shoploc-frontend/actions/runs/51396097665/job/158802972521): lint, 399 tests (28 files, with axe audits), build, image build, gateway test | `sha-7a99c77` ([docker](https://github.com/shoploc-athena/shoploc-frontend/actions/runs/51396097665/job/158804436174)) |

All the jobs above passed. Compose uses the `develop` tag of each image (`ghcr.io/shoploc-athena/<repository>:develop`). The `docker` job of the commit in the table publishes the same image with the tag `sha-<commit>`, which identifies the exact version.

The `e2e` and `paris` jobs of `shoploc-infra` ran on 21 December with the `develop` images of that day. The later changes of `store-service`, `order-service` and `shoploc-frontend` (section 5) are covered by the tests of their own CI, not yet by an end-to-end run. Every pull request and every push on `develop` of `shoploc-infra` runs the `e2e` job again with the current images.

## 2. Access for the teachers

The grid asks for read access to all the repositories for the two teachers. The six repositories of the `shoploc-athena` organisation are **public** (checked without logging in on 27 December 2026): the code, the pull requests and the CI results can be read without an invitation. The images on `ghcr.io` are public too: `docker compose pull` works without logging in.

## 3. Matrix

### 3.1 Microservice architecture (5 points)

Grid: relevant split of the services, consistent responsibilities, documentation up to date.

| Evidence | Document | Code or test | CI | Status |
|---|---|---|---|---|
| Services, their responsibilities and interactions (diagram) | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) | [`docker-compose.yml`](../docker-compose.yml) | infra build | Delivered. `notification-analytics-service` is a skeleton (health endpoint only) |
| Single entry point; the city comes from the host name | [ARCHITECTURE.md, section 3](ARCHITECTURE.md#3-gateway-and-cities) | [`nginx.conf`](https://github.com/shoploc-athena/shoploc-frontend/blob/7a99c77/nginx.conf), [`gateway.spec.js`](../e2e/tests/gateway.spec.js), [`test-gateway.mjs`](https://github.com/shoploc-athena/shoploc-frontend/blob/7a99c77/scripts/test-gateway.mjs) | infra e2e, frontend build | Delivered for Lille |
| One instance and one database per city | [ADR-06](ADR.md#adr-06-one-service-instance-per-city-selected-with-city), [DATA.md, section 2](DATA.md#2-databases), [RUN.md, section 7](RUN.md#7-start-the-optional-paris-services) | [`docker-compose.paris.yml`](../docker-compose.paris.yml), [`paris-stack.test.sh`](../tests/paris-stack.test.sh), [`ProductCityIsolationTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/product/ProductCityIsolationTest.java), [`StockCityIsolationTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/StockCityIsolationTest.java), [`ParisInstanceIntegrationTest`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/test/java/com/shoploc/order/controller/ParisInstanceIntegrationTest.java) | infra paris, store and order builds | Partial: the Paris services start with their own databases, but the gateway does not route Paris yet |
| Synchronous REST, no message broker | [ARCHITECTURE.md, section 4](ARCHITECTURE.md#4-communication-in-short), [ADR-08](ADR.md#adr-08-synchronous-rest-rather-than-a-message-broker) | | | Delivered (decision) |
| Documentation up to date | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) | | | Partial: the changes merged from 21 to 23 December are added to the documents by `shoploc-infra` #26 (GLOP-186), in review on 27 December |

### 3.2 Code architecture (5 points)

Grid: code architecture documented and justified. The criteria about the hexagonal architecture apply only if it is used.

| Evidence | Document | Code or test | CI | Status |
|---|---|---|---|---|
| Package diagram of each component | [CODE_ARCHITECTURE.md, sections 2 to 5](CODE_ARCHITECTURE.md#2-user-service-organisation-by-layers) | | | Delivered for `user-service`, `order-service` and the front end. Partial for `store-service`: section 3 describes its feature packages, which GLOP-180 is moving to layers (`store-service` #48 and #50 merged on 27 December, #51 in review) |
| Layer rules checked by a test | [CODE_ARCHITECTURE.md, section 4](CODE_ARCHITECTURE.md#4-order-service-and-notification-analytics-service) | [`LayeredArchitectureTest`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/test/java/com/shoploc/order/architecture/LayeredArchitectureTest.java) (ArchUnit) | order build | Delivered in `order-service` only |
| Choice of the layers and alternatives | [CODE_ARCHITECTURE.md, section 6](CODE_ARCHITECTURE.md#6-choices-and-trade-offs), [ADR-10](ADR.md#adr-10-layered-architecture-for-all-services) | | | Delivered. The hexagonal architecture was considered for `order-service` and not used (ADR-10), so the hexagonal criteria of the grid do not apply |

### 3.3 Persistence (3 points)

Grid: choices justified for each service, mapping.

| Evidence | Document | Code or test | CI | Status |
|---|---|---|---|---|
| One PostgreSQL database per service and city, and why | [DATA.md, sections 1 and 2](DATA.md#1-choices) | [`init-db.sh`](../db/init-db.sh), [`init-db.test.sh`](../tests/init-db.test.sh) | infra build | Delivered |
| Schema of each service | [DATA.md, sections 4 to 7](DATA.md#4-user-service-user_city) | Flyway migrations: [`user-service`](https://github.com/shoploc-athena/user-service/tree/704cb78/src/main/resources/db/migration) `V1` to `V3`, [`store-service`](https://github.com/shoploc-athena/store-service/tree/8c24f58/src/main/resources/db/migration) `V1` to `V5`, [`order-service`](https://github.com/shoploc-athena/order-service/tree/8e4ad75/src/main/resources/db/migration) `V1` to `V2` | build of each service | Delivered. `notification-analytics-service` has no database yet |
| Mapping and conventions (UUID, enums stored as strings with a `CHECK`, `version` column, no foreign key between services) | [DATA.md, sections 3 and 8](DATA.md#3-conventions-shared-by-the-services), [ADR-13](ADR.md#adr-13-integration-tests-on-a-real-postgresql-with-testcontainers), [ADR-14](ADR.md#adr-14-optimistic-locking-for-concurrent-writes) | Tests on PostgreSQL 16 with Testcontainers, for example [`DatabaseMigrationTest`](https://github.com/shoploc-athena/user-service/blob/704cb78/src/test/java/com/shoploc/user/database/DatabaseMigrationTest.java), [`StoreConstraintTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/StoreConstraintTest.java), [`StockConcurrencyTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/StockConcurrencyTest.java), [`FlywayMigrationIntegrationTest`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/test/java/com/shoploc/order/migration/FlywayMigrationIntegrationTest.java) | build of each service | Delivered |

### 3.4 Communication between services (4 points)

Grid: explicit contracts, resilience.

| Evidence | Document | Code or test | CI | Status |
|---|---|---|---|---|
| Public API contracts (OpenAPI) and JWT | [COMMUNICATION.md, sections 2 and 3](COMMUNICATION.md#2-authentication-and-city) | `/v3/api-docs` of each service | | Delivered for `user-service`, `store-service` and `order-service` |
| Error format | [COMMUNICATION.md, section 4](COMMUNICATION.md#4-errors) | | | Delivered |
| Internal call `order-service` → `store-service` (stock reservation and release), with its sequence diagram | [COMMUNICATION.md, section 5](COMMUNICATION.md#5-internal-api-stock-reservation), [ADR-09](ADR.md#adr-09-internal-api-with-a-shared-key-for-service-to-service-calls) | [`StoreServiceClient`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/main/java/com/shoploc/order/client/StoreServiceClient.java), [`InternalReservationController`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/main/java/com/shoploc/store/store/InternalReservationController.java); tests [`CreateOrderApiIntegrationTest`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/test/java/com/shoploc/order/controller/CreateOrderApiIntegrationTest.java), [`InternalReservationApiTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/InternalReservationApiTest.java), [`InternalApiKeyTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/security/InternalApiKeyTest.java), [`OrderReservationConcurrencyTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/OrderReservationConcurrencyTest.java) | store and order builds | Delivered |
| Resilience: 2 s timeout, compensation, idempotent reservation | [COMMUNICATION.md, section 6](COMMUNICATION.md#6-resilience), [ADR-15](ADR.md#adr-15-timeout-and-compensation-on-the-order--store-call-no-circuit-breaker-yet) | [`StoreServiceClientConfig`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/main/java/com/shoploc/order/config/StoreServiceClientConfig.java), [`OrderService`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/main/java/com/shoploc/order/service/OrderService.java); tests [`OrderServiceTest`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/src/test/java/com/shoploc/order/service/OrderServiceTest.java), [`OrderReservationRetryTest`](https://github.com/shoploc-athena/store-service/blob/8c24f58/src/test/java/com/shoploc/store/store/OrderReservationRetryTest.java) | store and order builds | Partial: no network retry and no circuit breaker; the release is tried once (GLOP-99); `POST /api/orders` has no idempotency key yet (GLOP-108). See [COMMUNICATION.md, section 7](COMMUNICATION.md#7-known-limits) |
| Events between services | [ADR-08](ADR.md#adr-08-synchronous-rest-rather-than-a-message-broker) | | | Deferred: no message broker (decision) |

### 3.5 Documentation (3 points)

Grid: clear diagrams, alternatives really explored, honest justifications.

| Evidence | Document | Status |
|---|---|---|
| Diagrams | 12 Mermaid diagrams, displayed by GitHub: [ARCHITECTURE.md](ARCHITECTURE.md) (2), [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md) (4), [DATA.md](DATA.md) (3), [COMMUNICATION.md](COMMUNICATION.md) (3, including two sequence diagrams) | Delivered |
| Alternatives explored | [ADR.md](ADR.md): decisions of the course file, then ADR-06 to ADR-15 with their options; [ARCHITECTURE.md, techniques considered and not used](ARCHITECTURE.md#techniques-considered-and-not-used); course file [Dossier_Architecture_Technique_R2.pdf](Dossier_Architecture_Technique_R2.pdf) | Delivered |
| Honest justifications and limits | [ARCHITECTURE.md, sections 6 and 7](ARCHITECTURE.md#6-differences-with-the-course-file), [CODE_ARCHITECTURE.md, section 7](CODE_ARCHITECTURE.md#7-known-limits), [DATA.md, section 9](DATA.md#9-known-limits), [COMMUNICATION.md, section 7](COMMUNICATION.md#7-known-limits), [RUN.md, section 6](RUN.md#6-what-does-not-work-yet) | Delivered |
| Access from the code repositories | `doc/README.md` in [`store-service`](https://github.com/shoploc-athena/store-service/blob/8c24f58/doc/README.md) and [`order-service`](https://github.com/shoploc-athena/order-service/blob/8e4ad75/doc/README.md); links in the README of `user-service` and `shoploc-frontend` | Partial: `notification-analytics-service` has no link to this folder |

## 4. Delivered, partial and deferred features

| Feature | Status | Described in |
|---|---|---|
| Merchant registration and its validation by the association | Delivered | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) |
| Login (JWT), roles and permissions, city check | Delivered | [COMMUNICATION.md, section 2](COMMUNICATION.md#2-authentication-and-city) |
| Password change at the first login of the association account (GLOP-164, GLOP-165) | Partial: `user-service` and `order-service` refuse the restricted token (GLOP-184); `store-service` does not read it yet | [COMMUNICATION.md, section 2](COMMUNICATION.md#2-authentication-and-city) (updated by #26) |
| Store profile, opening hours, articles, stock, images, public catalogue | Delivered | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) |
| Cart and creation of one order per store, with the stock reserved in `store-service` | Delivered in the API, payment at the store (`ON_SITE`) only | [COMMUNICATION.md, section 5](COMMUNICATION.md#5-internal-api-stock-reservation) |
| Ordering from the application | Partial: the gateway routes `/api/cart` and `/api/orders`, but the order screens of the front end are a prototype that does not call the API | [ARCHITECTURE.md, section 7](ARCHITECTURE.md#7-known-limits), [RUN.md, section 6](RUN.md#6-what-does-not-work-yet) |
| Gateway: routing, city from the host, login rate limit (GLOP-153) | Delivered | [ARCHITECTURE.md, section 3](ARCHITECTURE.md#3-gateway-and-cities) (rate limit added by #26) |
| Demo data | Delivered (Lille complete, Paris minimal) | [DEMO.md](DEMO.md), [README, project status](../README.md#project-status) |
| Paris | Partial: services and databases through the optional overlay (GLOP-114); the gateway does not route Paris | [RUN.md, section 7](RUN.md#7-start-the-optional-paris-services) |
| `store-service` organised in layers (GLOP-180) | Partial: in progress | [CODE_ARCHITECTURE.md, section 7](CODE_ARCHITECTURE.md#7-known-limits) |
| `notification-analytics-service` | Partial: skeleton with the health endpoint, no authentication | [ARCHITECTURE.md, sections 2 and 7](ARCHITECTURE.md#2-services-and-their-state) |
| Online payment, order preparation, pick-up, payouts | Deferred | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) |
| Favourites, loyalty points, notifications and statistics | Deferred | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state), [COMMUNICATION.md, section 1](COMMUNICATION.md#1-overview) |
| Collection itinerary (GLOP-103, GLOP-111) | Deferred: decided, not implemented | [ADR-12](ADR.md#adr-12-collection-itinerary-computed-locally-without-an-external-service) |
| `partner-mock`, Stripe integration, Grafana | Deferred: not built | [ARCHITECTURE.md, section 2](ARCHITECTURE.md#2-services-and-their-state) |
| Message broker, circuit breaker, network retry | Deferred | [ADR-08](ADR.md#adr-08-synchronous-rest-rather-than-a-message-broker), [ADR-15](ADR.md#adr-15-timeout-and-compensation-on-the-order--store-call-no-circuit-breaker-yet) |

## 5. Changes after 18 December 2026

The grid sets the date of the MVP to 18 December 2026, without a time. The table lists the pull requests merged into `develop` from that day on (Paris time). **Whether the teachers take them into account is not confirmed yet**: it has to be asked to them.

| Merged | Repository | Pull request |
|---|---|---|
| 18 Dec, 20:58 | `order-service` | #8: create orders from the cart with pick-up slots (GLOP-98) |
| 18 Dec, 22:49 | `shoploc-infra` | #24: align the documentation, sequence diagrams and ADR.md (GLOP-166, GLOP-172) |
| 20 Dec, 00:08 | `store-service`, `order-service` | #45 and #13: `doc/README.md` that links to the shared documentation (GLOP-173) |
| 21 Dec | `store-service` | #46: opening hours of a store (GLOP-138) |
| 21 Dec | `user-service` | #24: password change at the first login (GLOP-164) |
| 21 Dec | `shoploc-frontend` | #40: opening hours editor (GLOP-149); #39: first-login password change page (GLOP-165); #45: gateway route for the cart (GLOP-183); #41: article image upload (GLOP-151); #42: address and GPS validation (GLOP-148) |
| 21 Dec | `shoploc-infra` | #25: cart route in the documentation (GLOP-183); #18: optional Paris services (GLOP-114) |
| 23 Dec | `order-service` | #14: refuse restricted tokens (GLOP-184) |
| 23 Dec | `shoploc-frontend` | #46: login rate limit at the gateway (GLOP-153) |
| 27 Dec | `store-service` | #48 and #50: image and catalogue classes moved to layer packages (GLOP-180) |
| 21 Dec | `user-service`, `store-service`, `shoploc-frontend` | Dependency updates by Dependabot: `user-service` #25, `store-service` #47, `shoploc-frontend` #44 |

Pull requests still open on 27 December, not counted on this page: `shoploc-infra` #26 (documentation update, GLOP-186), #27 (end-to-end tests of the merchant journey, GLOP-126) and #28 (Lille and Paris isolation tests, GLOP-197); `store-service` #51 (GLOP-180); `order-service` #16 (GLOP-171); `shoploc-frontend` #47 (README update, GLOP-186); and the Dependabot updates.

## 6. Keeping this page right

When a version is handed in (next: GLOP 4, 26 January 2027), update section 1 (commits, CI links, test counts), the statuses of sections 3 and 4, and the list of section 5.
