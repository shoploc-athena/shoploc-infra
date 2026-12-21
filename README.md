# shoploc-infra

> Infrastructure repository of **ShopLoc**: Docker Compose, gateway configuration, end-to-end tests and project-wide documentation.

## Table of contents

1. [About](#about)
2. [Repository content](#repository-content)
3. [Prerequisites](#prerequisites)
4. [Configuration](#configuration)
5. [Usage](#usage)
6. [Gateway and cities](#gateway-and-cities)
7. [Databases](#databases)
8. [End-to-end tests](#end-to-end-tests)
9. [Branching and commits](#branching-and-commits)
10. [Security](#security)
11. [Project status](#project-status)
12. [Team](#team)

## About

ShopLoc is a multi-city local commerce platform split into microservices, each living in its own repository. This repository starts the whole platform locally from the images published by each repository's pipeline, and holds the documentation shared by all services: [ARCHITECTURE.md](doc/ARCHITECTURE.md), [ADR.md](doc/ADR.md), [CODE_ARCHITECTURE.md](doc/CODE_ARCHITECTURE.md), [DATA.md](doc/DATA.md), [COMMUNICATION.md](doc/COMMUNICATION.md), [RUN.md](doc/RUN.md) and [DEMO.md](doc/DEMO.md). The reasons behind the choices are in the course architecture file, [Dossier_Architecture_Technique_R2.pdf](doc/Dossier_Architecture_Technique_R2.pdf).

| Repository | Purpose |
|---|---|
| `user-service` | Accounts, roles, authentication, loyalty |
| `store-service` | Shops, catalogue, stock, favourites |
| `order-service` | Cart, orders, payment, pick-up |
| `notification-analytics-service` | Notifications, statistics and reports |
| `shoploc-frontend` | Web application and gateway (nginx): routes each `/api` prefix to its service and sets the city |
| `shoploc-infra` | **This repository** |

## Repository content

```text
shoploc-infra
├── docker-compose.yml    # Starts the database, the services and the front end (gateway)
├── docker-compose.demo.yml  # Overlay that loads the demo data (accounts, stores, articles)
├── doc/                  # Architecture, decisions (ADR), code, data, communication, run guide, demo data, course file
├── db/init-db.sh         # Creates one database and one user per service instance
├── e2e/                  # End-to-end tests (Playwright)
├── .env.example          # Template of the environment variables
├── CONTRIBUTING.md
├── SECURITY.md
└── README.md
```

## Prerequisites

- Git
- Docker Desktop, with at least 4 GB of memory allocated
- Node.js (current LTS), only to run the end-to-end tests

The service images are downloaded from GitHub Container Registry, so the other repositories do not need to be cloned. The images are built for `linux/amd64`: on Apple Silicon Macs they run through emulation.

## Configuration

1. Copy the template: `cp .env.example .env`
2. Edit `.env` and replace every `change-me` with a password of your choice (local development only).
3. Add the local city hosts to your hosts file (`/etc/hosts` on macOS and Linux, `C:/Windows/System32/drivers/etc/hosts` on Windows, as administrator):

```text
127.0.0.1 lille.shoploc.local paris.shoploc.local
```
Variables to set in `.env`:

| Variable | Used by | Description |
|---|---|---|
| `JWT_SECRET` | `user-service`, `store-service`, `order-service` | Shared secret that signs and verifies the login tokens (JWT, HS256). At least 32 random bytes: generate it with `openssl rand -base64 48`. Changing it invalidates every token already issued. |
| `ASSOCIATION_ADMIN_EMAIL` | `user-service` | Email of the first association account, created at startup if no association account exists. |
| `ASSOCIATION_ADMIN_PASSWORD` | `user-service` | Password of that account (12 characters minimum). Never logged. |
| `INTERNAL_API_KEY` | `order-service`, `store-service` | Shared key for the internal calls between the two services (stock reservation, header `X-Internal-Api-Key`). Generate it with `openssl rand -base64 48` (at least 32 characters). The gateway does not route `/internal`. Without it, `store-service` starts but answers 401 to every internal call, so no order can reserve stock. |

`CITY` is set in `docker-compose.yml`, not in `.env`: each city instance has its own value (`lille` today). A Paris instance will use `CITY: paris`. A service rejects a token issued for another city.

`STORE_SERVICE_URL` is also set in `docker-compose.yml`, because it is not a secret: each `order-service` instance calls the `store-service` of its own city through the Docker network (`http://store-service-lille:8080` for Lille). `order-service` refuses to start without it.

In the CI, these variables get fake values reserved for tests.

The `.env` file contains secrets and is ignored by Git. Never commit it.

## Usage

```bash
docker compose pull          # download the latest images
docker compose up -d --wait  # start the platform and wait until it is healthy
docker compose ps            # check the state of every container
docker compose down          # stop it (the data and the images are kept)
```

Once the platform is running:

| URL | Description |
|---|---|
| http://lille.shoploc.local:3000 | Web application (Lille) |
| http://lille.shoploc.local:3000/api/products | Catalogue, through the gateway |
| http://localhost:8080/actuator/health | Health of `store-service` (8081: user, 8082: order, 8083: notification) |
| http://localhost:8080/swagger-ui.html | API documentation of `store-service` (Swagger) |

To start with ready-to-use demo accounts, stores and articles, add the demo overlay:
`docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d --wait`. The accounts and the
password are listed in [doc/DEMO.md](doc/DEMO.md).

`http://localhost:3000` answers **404** on purpose: the gateway only serves known city hosts. Set `FRONTEND_PORT` in `.env` if port 3000 is already used on your machine.

## Gateway and cities

The front end container runs nginx, which is the single entry point. Each city has its own instance of every service.

| Path | Service (Lille instance) |
|---|---|
| `/api/users` | `user-service-lille` |
| `/api/stores`, `/api/articles`, `/api/products` | `store-service-lille` |
| `/api/cart`, `/api/orders` | `order-service-lille` |

- The city is deduced from the host name (`lille.shoploc.local`) and sent to the services in the `X-City` header. An `X-City` header sent by the browser is overwritten, so it is never forwarded.
- An unknown host receives a 404 from nginx and no service is called.
- To add a city, copy the `server` block of `nginx.conf` in `shoploc-frontend`, add the `*-paris` services to `docker-compose.yml`, and add three databases in `db/init-db.sh`.

## Databases

A single PostgreSQL server hosts one database per service instance. Each instance has its own user, and no other user can connect to that database.

| Database and user | Used by |
|---|---|
| `store_lille` | `store-service-lille` |
| `user_lille` | `user-service-lille` |
| `order_lille` | `order-service-lille` |

`db/init-db.sh` creates them the first time the `db-data` volume is created. To apply a change to this script, delete the volume with `docker compose down -v` (this also deletes the data).

## Article images

The images uploaded by merchants are stored by `store-service-lille` in `/data/images`, on the named volume `store-lille-images`.

| Command | Images |
|---|---|
| `docker compose restart store-service-lille` | kept |
| `docker compose down` then `docker compose up -d` | kept |
| `docker compose down -v` | **deleted** (the database too) |

Backup of the volume (creates `store-lille-images.tar.gz` in the current folder):

```bash
VOLUME=$(docker volume ls -q | grep store-lille-images)
docker run --rm -v "$VOLUME":/data -v "$(pwd)":/backup alpine \
  tar czf /backup/store-lille-images.tar.gz -C /data .
```

Restore (replaces the files of the volume with the backup):

```bash
VOLUME=$(docker volume ls -q | grep store-lille-images)
docker run --rm -v "$VOLUME":/data -v "$(pwd)":/backup alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/store-lille-images.tar.gz -C /data"
```

The files belong to the user `app` of the container. If you see permission errors in `docker compose logs store-service-lille`, remove the volume (`docker compose down -v`) and start again.

## End-to-end tests

With the platform running:

```bash
cd e2e
npm ci
npx playwright install chromium
npm test
```

The tests check the catalogue in the browser, the routing of each API prefix and the 404 for unknown hosts. They also run in the CI of this repository.

## Branching and commits

- `main`: stable, protected, changes only through pull requests.
- `develop`: integration branch.
- Branches are named `feature/<TICKET>-short-description`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(compose): add the front end to the stack [GLOP-41]`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability. The repository is monitored by Dependabot (images used in the Compose file) and GitHub secret scanning with push protection.

## Project status

| Item | Status |
|---|---|
| Docker Compose with all services, health checks and memory limits | Done |
| Gateway with city header (Lille) | Done |
| One database per service instance (Lille) | Done |
| End-to-end tests in CI | Done |
| Security scanning | Done |
| Demo data (Lille complete, Paris minimal) | Done |
| Paris instances | Planned |
| Architecture diagrams | Done ([doc/](doc/ARCHITECTURE.md)) |

## Team

Master MIAGE, Université de Lille.

- Marie
- Lan
- Brunine
- Angela
