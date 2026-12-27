# Code architecture

How the code of each ShopLoc component is organised, as implemented on the `develop` branches. The overall system is described in [ARCHITECTURE.md](ARCHITECTURE.md), the data in [DATA.md](DATA.md), the exchanges in [COMMUNICATION.md](COMMUNICATION.md).

## 1. Overview

| Component | Language / framework | Organisation of the code | State |
|---|---|---|---|
| `user-service` | Java 21, Spring Boot | Layers (by technical type) | Implemented |
| `store-service` | Java 21, Spring Boot | Layers (by technical type) | Implemented |
| `order-service` | Java 21, Spring Boot | Layers (by technical type) | Implemented: cart and order creation |
| `notification-analytics-service` | Java 21, Spring Boot | One application class | Skeleton |
| `shoploc-frontend` | React, Redux Toolkit | Features (by business area) | Implemented |

The three backend services with business code use layers, which the team prefers (ADR-10). `store-service` was written by features and converted to layers in GLOP-180, after the MVP. The front end uses features. Section 6 gives the reasons and the costs.

## 2. user-service: organisation by layers

Base package: `com.shoploc.user`. Each package groups classes of the same technical kind.

```mermaid
flowchart TD
    controller["controller<br/>REST endpoints"]
    service["service<br/>business rules"]
    repository["repository<br/>database access"]
    entity["entity<br/>JPA tables and enums"]
    dto["dto<br/>request and response objects"]
    security["security<br/>JWT creation"]
    config["config<br/>Spring and OpenAPI setup"]
    exception["exception<br/>errors and handler"]
    validation["validation<br/>password rule"]

    controller --> service
    controller --> dto
    service --> repository
    service --> security
    service --> exception
    repository --> entity
    service --> entity
    config --> service
```

| Package | Content |
|---|---|
| `controller` | `AuthController` (login), `UserController` (merchant sign-up, list and detail of merchant requests), `MerchantDecisionController` (accept, reject requests), `PasswordController` (password change) |
| `service` | `AuthService` (login and password change), `MerchantService`, `MerchantDecisionService`, `AssociationInitializationService` (creates the first administrator account at start-up) |
| `repository` | Spring Data interfaces: `AppUserRepository`, `MerchantRequestRepository`, `UserPermissionRepository` |
| `entity` | `AppUser`, `MerchantRequest`, `UserPermission` and the enums `UserRole`, `UserStatus`, `PermissionType`, `MerchantRequestStatus` |
| `dto` | Objects exchanged with the API, so the entities are never exposed |
| `security` | `JwtService`: builds and signs the token; `PasswordChangeRequiredFilter`: a token with the claim `pwd_change_required` only gives access to the password change |
| `config` | `SecurityConfig`, `OpenApiConfig`, `ShoplocProperties`, start-up runner |
| `exception` | Business exceptions and `ApiExceptionHandler` (maps them to `application/problem+json`) |
| `validation` | `@PasswordUtf8Size`: limits the password size in bytes |

**Rule of the layers:** a controller calls a service, a service calls a repository. A controller never calls a repository directly.

## 3. store-service: organisation by layers

Base package: `com.shoploc.store`. Each package groups classes of the same technical kind, as in `user-service`. `store-service` was organised by features until GLOP-180 (ADR-10).

```mermaid
flowchart TD
    controller["controller<br/>REST endpoints,<br/>exception handler"]
    service["service<br/>business rules"]
    repository["repository<br/>database access"]
    entity["entity<br/>JPA tables and enums"]
    dto["dto<br/>request and response objects"]
    security["security<br/>internal API key filter,<br/>problem+json handlers"]
    exception["exception<br/>business exceptions"]
    config["config<br/>Spring and OpenAPI setup,<br/>properties, sample data"]

    controller --> service
    controller --> dto
    controller --> entity
    controller --> exception
    controller --> security
    service --> repository
    service --> dto
    service --> entity
    service --> exception
    service --> config
    repository --> entity
    dto --> entity
    config --> repository
    config --> entity
    config --> security
```

| Package | Content |
|---|---|
| `controller` | `StoreController`, `ArticleController`, `StockController`, `OpeningHoursController`, `InternalReservationController` (internal API for `order-service`), `ProductController` (public catalogue), `ArticleImageController` and `PublicImageController` (article images), and `ApiExceptionHandler` (maps the exceptions to `application/problem+json`) |
| `service` | `StoreService`, `ArticleService`, `StockService`, `OrderReservationService` (stock reservations of the orders), `OpeningHoursService` (with the package-private `OpeningHoursRules`), `CatalogService`, `ArticleImageService`, `ImageProcessor`, `ImageStorage`, and `StoreOwnershipChecker` (a merchant edits only their own store) |
| `repository` | Spring Data interfaces: `StoreRepository`, `ArticleRepository`, `StockRepository`, `StockReservationRepository`, `StoreOpeningHoursRepository`, `StoreExceptionalHoursRepository`, `ArticleImageRepository`, and `CatalogRepository` (read queries of the public catalogue) |
| `entity` | `Store`, `Article`, `ArticleImage`, `Stock`, `StockReservation`, `StoreOpeningHours`, `StoreExceptionalHours` and the enums `StoreStatus`, `ArticleType`, `ReservationStatus` |
| `dto` | Objects exchanged with the API, so the entities are never exposed: `CreateStoreRequest`, `UpdateStoreRequest`, `StoreResponse`, `PublicStoreResponse`, `StoreProfile`, `OpeningHoursRange`, `CatalogArticle`. A few small response records are nested in the class that builds them (for example `StockService.StockResponse`) |
| `security` | `InternalApiKeyFilter` (internal API), problem+json handlers for 401 and 403 |
| `exception` | Business exceptions (`StoreNotFoundException`, `ArticleNotFoundException`, `StockException`…) |
| `config` | `SecurityConfig` (two security chains: public/user API and `/internal/**`), `OpenApiConfig`, properties (`ShoplocProperties`, `ImageProperties`, `InternalApiProperties`), `ImageConfig`, `ClockConfig`, and `DataInitializer` (the sample data of the `dev` profile) |

**Rule of the layers:** a controller calls a service, a service calls a repository. A controller never calls a repository directly.

Dependencies go in one direction, with no cycle: `controller` → `service`, `dto`, `entity`, `exception` and `security`; `service` → `repository`, `dto`, `entity`, `exception` and `config` (the image properties); `config` → `repository`, `entity` and `security`; `repository` and `dto` → `entity`. `entity`, `exception` and `security` depend on no other package of the service. This was checked on the imports at the end of GLOP-180; no test in the build checks it (see section 7).

`ApiExceptionHandler` is in `controller` and not in `exception`, unlike in `user-service` and `order-service`: it refers to the controllers (its nested handlers apply to given controllers), so in `exception` it would create a cycle (`controller` → `service` → `exception` → `controller`).

## 4. order-service and notification-analytics-service

**`order-service`** is organised by layers, like `user-service` (GLOP-171). Base package: `com.shoploc.order`. It adds a `client` package for the calls to `store-service`, so the rest of the code does not depend on how those calls are made.

```mermaid
flowchart TD
    controller["controller<br/>REST endpoints"]
    service["service<br/>business rules"]
    repository["repository<br/>database access"]
    entity["entity<br/>JPA tables and enums"]
    dto["dto<br/>request and response objects"]
    client["client<br/>calls to store-service"]
    exception["exception<br/>errors and handler"]
    security["security<br/>JSON answers to 401 and 403"]
    config["config<br/>Spring, OpenAPI, settings, HTTP client"]

    controller --> service
    controller --> dto
    controller --> config
    service --> repository
    service --> client
    service --> dto
    service --> entity
    service --> exception
    service --> config
    repository --> entity
    dto --> entity
    exception --> entity
    client --> config
    client --> exception
    config --> security
```

| Package | Content |
|---|---|
| `controller` | `CartController` (read and change the cart), `OrderController` (create the orders) |
| `service` | `CartService`, `OrderService` (use cases, totals, release of the stock on failure), `CartPersistenceService` and `OrderPersistenceService` (the database writes, each in its own transaction), `CartContent` (the cart as read, with its version) |
| `repository` | Spring Data interfaces: `CartRepository`, `CartItemRepository`, `CheckoutRepository` |
| `entity` | `Cart`, `CartItem`, `Checkout`, `CustomerOrder`, `OrderLine`, `OrderStatusHistory` and the enums `OrderStatus`, `PaymentMode`, `PaymentStatus` |
| `dto` | Request and response bodies, validated with Jakarta Validation |
| `client` | `StoreServiceClient`: stores, published articles and prices, stock reservation and release |
| `exception` | Business exceptions and `ApiExceptionHandler` (maps them to `application/problem+json`) |
| `security` | `ProblemJsonHandlers`: JSON answers to `401` and `403`; `PasswordChangeRequiredFilter`: refuses a token with the claim `pwd_change_required` (`403`, see [COMMUNICATION.md](COMMUNICATION.md), section 2) |
| `config` | `SecurityConfig`, `OpenApiConfig`, `ShoplocProperties`, `StoreServiceClientConfig` (HTTP client and its timeout), `ApplicationConfig` (clock and settings) |

**Rules of the layers**, checked by `LayeredArchitectureTest` (ArchUnit) on every build: calls go one way only, controller → service → repository or client, so a controller never calls a repository. `@Transactional` is on the service layer only, and no transaction is open during a call to `store-service`. Dependencies are injected through the constructor.

**`notification-analytics-service`** contains only the Spring Boot application class and the configuration. It is planned to use the same layers.

## 5. shoploc-frontend: organisation by features

React application in `src/`, with Redux Toolkit for the state.

```mermaid
flowchart TD
    app["app<br/>store, apiClient, navigation"]
    auth["features/auth"]
    admin["features/admin"]
    mr["features/merchantRequests"]
    stores["features/stores"]
    articles["features/articles"]
    products["features/products"]
    orders["features/orders"]

    auth --> app
    admin --> app
    mr --> app
    mr --> auth
    stores --> app
    articles --> app
    products --> app
    orders --> app
```

- `app/` holds what is shared: the Redux store, `apiClient.js` (the only place that calls `fetch`, adds the token and handles `401`), the navigation and the modal dialog.
- `features/auth` also holds the password change page and the guard that keeps a session with a restricted token on it. `features/stores` holds the store profile, the address suggestions, the map and the opening hours editor.
- `features/<name>/` holds the pages (`.jsx`), the Redux slice (`…Slice.js`), the API calls (`…Api.js`) and the helpers of one business area.
- Tests are next to the code they test; `test/` holds the shared setup and the accessibility check.
- Code under `features/` depends on `app/`, and on another feature only when needed (`merchantRequests` reads the session from `auth`).

## 6. Choices and trade-offs

| Choice | Why | Cost |
|---|---|---|
| Layers in `user-service`, `order-service` and `store-service` | Simple to learn and to find a class by its role; fits small services with few business concepts; the team prefers it; the same organisation in the three services | Code of one business concept is spread over several packages; it grows badly as concepts are added |
| Features in the frontend | Everything about one concept is together, so a change touches one package | Some code (`app/`) is shared and sits outside the features |
| `ApiExceptionHandler` of `store-service` in `controller` | It refers to the controllers; in `exception` it would create a cycle between the packages | Not in the same package as in `user-service` and `order-service` |
| DTOs separate from entities in `user-service` | The API does not change when the tables change | More classes to write |
| Business exceptions mapped in one `ApiExceptionHandler` per service | The same error format everywhere (see [COMMUNICATION.md](COMMUNICATION.md)) | The handler is duplicated in the three services (no shared library) |
| No shared library between services | Each service builds, tests and deploys alone | Duplicated code (JWT checks, error format) |

We did not use a hexagonal architecture (ports and adapters). The services are small, and the extra interfaces would have cost more time than they bring. It was considered for `order-service` in a first version of GLOP-98, then set aside on 14 December 2026 to stay consistent with the course file, which does not describe it, and with the other services (GLOP-171). Business rules sit in the `service` classes and use Spring Data repositories directly. The decision is recorded in [ADR.md](ADR.md) (ADR-10).

## 7. Known limits

- **Package dependencies** were cleaned in GLOP-178: no cycle between packages in `user-service` and `store-service`, and the unused `Product` entity, repository and table were removed.
- **The layers are checked by the build only in `order-service`** (`LayeredArchitectureTest`, ArchUnit). In `user-service` and `store-service`, the direction of the calls and the absence of cycles rely on review: for `store-service` they were checked on the imports at the end of GLOP-180, and a new import could break them without failing the build. An ArchUnit test could be added; it is not planned.
- **Duplicated code** between `user-service`, `store-service` and `order-service` (error handler, JWT validation). Not planned: a shared library would couple the build of the services. Accepted for now.
- **`notification-analytics-service` has no business code yet.**