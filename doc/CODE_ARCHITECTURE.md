# Code architecture

How the code of each ShopLoc component is organised, as implemented on the `develop` branches. The overall system is described in [ARCHITECTURE.md](ARCHITECTURE.md), the data in [DATA.md](DATA.md), the exchanges in [COMMUNICATION.md](COMMUNICATION.md).

## 1. Overview

| Component | Language / framework | Organisation of the code | State |
|---|---|---|---|
| `user-service` | Java 21, Spring Boot | Layers (by technical type) | Implemented |
| `store-service` | Java 21, Spring Boot | Features (by business area) | Implemented |
| `order-service` | Java 21, Spring Boot | Layers (by technical type) | Implemented: cart and order creation |
| `notification-analytics-service` | Java 21, Spring Boot | One application class | Skeleton |
| `shoploc-frontend` | React, Redux Toolkit | Features (by business area) | Implemented |

The backend services were written by different people, so two styles coexist (layers and features). The team prefers layers: the new services will use them, and `store-service` is planned to be converted after the MVP (GLOP-180). Section 6 gives the reasons and the costs.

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

## 3. store-service: organisation by features

Base package: `com.shoploc.store`. Each package groups everything about one business area: controller, service, repository, entity.

```mermaid
flowchart TD
    store["store<br/>stores, articles, stock,<br/>reservations, ownership check"]
    product["product<br/>public catalogue, dev sample data"]
    image["image<br/>article images"]
    security["security<br/>internal API key filter,<br/>problem+json handlers"]
    exception["exception<br/>business exceptions"]
    handler["handler<br/>exception handler"]
    config["config<br/>Spring and OpenAPI setup"]

    product --> store
    product --> image
    image --> store
    image --> exception
    store --> security
    store --> exception
    handler --> store
    handler --> exception
    config --> security
```

| Package | Content |
|---|---|
| `store` | Stores (`Store`, `StoreController`, `StoreService`), articles (`Article…`), stock (`Stock…`), reservations (`StockReservation`, `OrderReservationService`, `InternalReservationController`), opening hours, and `StoreOwnershipChecker` (a merchant edits only their own store) |
| `product` | Public catalogue read model (`CatalogArticle`, `CatalogService`, `ProductController`) and `DataInitializer`, the sample data of the `dev` profile |
| `image` | Upload, processing (`ImageProcessor`), storage and download of article images |
| `security` | `InternalApiKeyFilter` (internal API), problem+json handlers for 401 and 403 |
| `exception` | Business exceptions (`StoreNotFoundException`, `ArticleNotFoundException`, `StockException`…) |
| `handler` | `ApiExceptionHandler`: maps the exceptions to `application/problem+json` |
| `config` | `SecurityConfig` (two security chains: public/user API and `/internal/**`), `OpenApiConfig`, properties, clock |

Within a feature package, a controller calls a service and a service calls a repository, as in `user-service`.

Dependencies go in one direction, with no cycle: `handler` → `store` and `exception`; `store` → `security` and `exception`; `image` → `store` and `exception`; `product` → `store` and `image`; `config` → `security`.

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
| Layers in `user-service` (and in the next backend services) | Simple to learn and to find a class by its role; fits small services with few business concepts; the team prefers it | Code of one business concept is spread over several packages; it grows badly as concepts are added |
| Features in `store-service` and the frontend | Everything about one concept is together, so a change touches one package | Some classes (security, exceptions) are shared and sit outside the features; differs from the other services |
| DTOs separate from entities in `user-service` | The API does not change when the tables change | More classes to write |
| Business exceptions mapped in one `ApiExceptionHandler` per service | The same error format everywhere (see [COMMUNICATION.md](COMMUNICATION.md)) | The handler is duplicated in both services (no shared library) |
| No shared library between services | Each service builds, tests and deploys alone | Duplicated code (JWT checks, error format) |

We did not use a hexagonal architecture (ports and adapters). The services are small, and the extra interfaces would have cost more time than they bring. It was considered for `order-service` in a first version of GLOP-98, then set aside on 14 December 2026 to stay consistent with the course file, which does not describe it, and with the other services (GLOP-171). Business rules sit in the `service` classes and use Spring Data repositories directly. The decision is recorded in [ADR.md](ADR.md) (ADR-10).

## 7. Known limits

- **Package dependencies** were cleaned in GLOP-178: no cycle between packages in `user-service` and `store-service`, and the unused `Product` entity, repository and table were removed.
- **Two styles in the backend** (layers in `user-service`, features in `store-service`). The team prefers layers. Converting `store-service` is tracked in GLOP-180 and is not done before the MVP: moving about sixty files of a working service is risky and adds no feature.
- **Duplicated code** between `user-service`, `store-service` and `order-service` (error handler, JWT validation). Not planned: a shared library would couple the build of the services. Accepted for now.
- **`notification-analytics-service` has no business code yet.**