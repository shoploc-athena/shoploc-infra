# Run guide

How to start, check, stop and reset ShopLoc on your machine. The variables are explained in the [README](../README.md#configuration). The architecture is in [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. What you need

- Git
- Docker Desktop, with at least 4 GB of memory allocated
- Node.js (current LTS), only to run the end-to-end tests
- `openssl`, to generate the secrets (included with Git for Windows and macOS)

The service images are downloaded from GitHub Container Registry, so you do not need to clone the other repositories. The images are built for `linux/amd64`: on Apple Silicon Macs they run through emulation and start more slowly.

## 2. Start the platform

**1. Get this repository**

```bash
git clone https://github.com/shoploc-athena/shoploc-infra.git
cd shoploc-infra
```

**2. Create your `.env` file**

```bash
cp -n .env.example .env
```

`-n` means "do not overwrite": if you already have a `.env`, it is kept.

Open `.env` and replace every `change-me`. Generate the two secrets with:

```bash
openssl rand -base64 48
```

Use one result for `JWT_SECRET` and another one for `INTERNAL_API_KEY`. The password of `ASSOCIATION_ADMIN_PASSWORD` needs 12 characters minimum. The `.env` file contains secrets and is ignored by Git: never commit it, never paste it in a ticket or a message.

> **Note:** `ASSOCIATION_ADMIN_EMAIL` and `ASSOCIATION_ADMIN_PASSWORD` are only used to create the association account the first time the platform starts on an empty database. If the account already exists, changing these values in `.env` does not change it: log in with the original values, or reset the local data (section 8).

**3. Add the city hosts**

The gateway chooses the city from the host name. Add this line to your hosts file (as administrator):

- macOS and Linux: `/etc/hosts`
- Windows: `C:\Windows\System32\drivers\etc\hosts`

```text
127.0.0.1 lille.shoploc.local paris.shoploc.local
```

**4. Start**

```bash
docker compose pull
docker compose up -d --wait
```

`--wait` makes the command wait until every container is healthy. The first start takes a few minutes: the databases are created, then each service applies its migrations.

### Services, ports and start order

| Service | Role | Host port (Lille / Paris overlay) | Health URL |
|---|---|---|---|
| `db` | PostgreSQL: one database per service and per city (`user_<city>`, `store_<city>`, `order_<city>`). | Not published | Compose checks readiness with `pg_isready` inside the container |
| `store-service-lille` / `store-service-paris` | Stores, articles, stock, images and the public catalogue; reserves the stock asked by `order-service`. | 8080 / 8084 | `http://localhost:8080/actuator/health` / `http://localhost:8084/actuator/health` |
| `user-service-lille` / `user-service-paris` | Accounts and login (JWT), merchant registration and its validation by the association. | 8081 / 8085 | `http://localhost:8081/actuator/health` / `http://localhost:8085/actuator/health` |
| `order-service-lille` / `order-service-paris` | Cart and orders (one order per store, paid at the store). | 8082 / 8086 | `http://localhost:8082/actuator/health` / `http://localhost:8086/actuator/health` |
| `notification-analytics-service` | Notifications and statistics: a skeleton, only the health endpoint for now. | 8083 / — | `http://localhost:8083/actuator/health` |
| `frontend` | React web application and nginx gateway: it sends each `/api/...` call to the services of the city given by the host name. | 3000 by default (`FRONTEND_PORT`) / unchanged | No healthcheck |

Compose starts `db` before the Lille services; each Lille Java service waits for `db` to be healthy. The notification service has no `depends_on` entry. The frontend waits for the Lille store, user and order services to be healthy. With the Paris overlay, each Paris service waits for a healthy `db`, and `order-service-paris` also waits for `store-service-paris` to be healthy. These dependencies determine the start order; `docker compose up -d --wait` waits on the configured healthchecks as services start.

### Which version is running

The images use the moving tag `develop`. `docker compose pull` moves the local tag to the newest image, but a container that is already running keeps the image it was created from until `docker compose up -d` recreates it. So the tag does not tell which version is running: read the revision (the commit) from the container.

```bash
docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $(docker compose ps -q store-service-lille)
```

Do the same for `user-service-lille`, `order-service-lille`, `notification-analytics-service` and `frontend` (add the same `-f` files as for the other commands if you use an overlay). To see the commit of an image that you have just pulled, inspect the image instead: `docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' ghcr.io/shoploc-athena/store-service:develop`. The CI of each service also publishes an image tagged `sha-<commit>` for the same commit.

## 3. Check that it works

```bash
docker compose ps
```

Every service must be `healthy` (the front end has no health check and just needs to be `Up`).

| What | URL |
|---|---|
| Web application (Lille) | http://lille.shoploc.local:3000 |
| Catalogue through the gateway | http://lille.shoploc.local:3000/api/products |
| Health of `store-service` | http://localhost:8080/actuator/health |
| Health of `user-service` | http://localhost:8081/actuator/health |
| Health of `order-service` | http://localhost:8082/actuator/health |
| Health of `notification-analytics-service` | http://localhost:8083/actuator/health |
| API documentation of `store-service` | http://localhost:8080/swagger-ui.html |
| API documentation of `user-service` | http://localhost:8081/swagger-ui.html |

`http://localhost:3000` answers **404** on purpose: the gateway only serves known city hosts (always use `lille.shoploc.local`).

To run the automated checks (catalogue in a browser, routing of each API prefix, 404 for unknown hosts):

```bash
cd e2e
npm ci
npx playwright install chromium
npm test
cd ..
```

The last line brings you back to the root of the repository, where the `docker compose` commands of the next sections must be run.

## 4. First use

With the platform started as in section 2, the catalogue only contains the two sample articles loaded by the `dev` profile (a baguette and a goat cheese). To fill it with ready-made accounts, stores and articles, use the demo data (section 5) instead of the scenario below.

1. Open http://lille.shoploc.local:3000 and log in with `ASSOCIATION_ADMIN_EMAIL` and `ASSOCIATION_ADMIN_PASSWORD` from your `.env`. This account is created by `user-service` at the first start. Its first login asks you to choose a new password (12 to 72 characters, different from the one in `.env`); once it is changed, you arrive in the association area and the password of `.env` no longer works.
2. In another browser window, register as a merchant with the merchant sign-up form. The request stays pending.
3. Back in the association account, open the merchant requests and accept it. The merchant can now log in, create their store and add articles.
4. The public catalogue shows the published articles of active stores, together with the two sample articles.

## 5. Start with demo data

For a presentation or a test, you can start with fictitious accounts, stores and articles. The accounts, the demo password and the fixed ids are in [DEMO.md](DEMO.md). Never use the demo overlay in production.

> **Warning:** `down -v` deletes the volumes of the platform, so **all your local data** (accounts, stores, orders and the uploaded article photos). The downloaded Docker images are kept. Run it only the first time you start the demo, so that no earlier data stays mixed with the demo data.

```bash
docker compose -f docker-compose.yml -f docker-compose.demo.yml pull
docker compose -f docker-compose.yml -f docker-compose.demo.yml down -v   # first time only: deletes all local data
docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d --wait
```

The next times, run only the `up` command.

Do not go back from the demo mode to the normal mode on the same volume without resetting it first: Flyway refuses to start (see "Problems and solutions"). The other way round, the catalogue mixes sample and demo products (same table).

To check the cart and the orders of the demo customer through the gateway, run `npm run test:demo` in `e2e` (see the README, section "End-to-end tests").

## 6. What does not work yet

- **Orders**: the cart and order API of `order-service` works and the gateway routes `/api/cart` and `/api/orders` (GLOP-183), but the order screens of the front end are a prototype that does not call this API, so a customer cannot place an order from the application yet.
- **Notifications**: `notification-analytics-service` starts but does nothing yet.
- **Paris gateway**: the optional Paris service instances can be started as described in section 7, but the
  frontend gateway does not route Paris yet. The services are available directly on localhost ports 8084–8086.

## 7. Start the optional Paris services

The Paris instances are optional and are not routed by the frontend. They publish `store-service` on port
8084, `user-service` on 8085 and `order-service` on 8086, bound to localhost.

The PostgreSQL init scripts run only when the `db-data` volume is first created. To add Paris to an existing
Lille installation without deleting its data, start the database with the Paris overlay, then run the
repeatable database setup script before starting the Paris services:

The first command recreates the PostgreSQL container because the Paris overlay adds environment variables.
This briefly interrupts database access for Lille services; existing data remains in the volume.

```bash
docker compose -f docker-compose.yml -f docker-compose.paris.yml up -d --wait db
docker compose -f docker-compose.yml -f docker-compose.paris.yml exec -T db sh /usr/local/bin/ensure-paris-db.sh
docker compose -f docker-compose.yml -f docker-compose.paris.yml pull store-service-paris user-service-paris order-service-paris
docker compose -f docker-compose.yml -f docker-compose.paris.yml up -d --wait --wait-timeout 240 store-service-paris user-service-paris order-service-paris
```

The first command creates the Paris databases automatically on a new volume. On an existing volume, the
second command creates only missing Paris roles and databases and can safely be repeated. Keep the Paris
passwords in `.env` unchanged after setup, or rerun the script and restart the Paris services after changing
them. To load Paris demo accounts and articles, add `-f docker-compose.paris.demo.yml` to the final `up`
command. Add `-f docker-compose.demo.yml` as well if you also want Lille demo data.

The Paris gateway host is not configured yet: use the services directly (for example
`http://localhost:8085/actuator/health`). Do not use `paris.shoploc.local:3000` until the frontend routing
change is delivered.

## 8. Everyday commands

| Goal | Command |
|---|---|
| See the logs of a service | `docker compose logs -f store-service-lille` (`Ctrl+C` to leave) |
| Restart a service | `docker compose restart store-service-lille` |
| Stop the platform temporarily, keeping its containers and data | `docker compose stop` |
| Stop the platform, keep the data | `docker compose down` |
| Update to the latest images | `docker compose pull` then `docker compose up -d --wait` |

When using the Lille demo overlay, add `-f docker-compose.yml -f docker-compose.demo.yml` to these commands.
To manage both cities, also include `-f docker-compose.paris.yml`; add `-f docker-compose.paris.demo.yml`
only when using Paris demo data.

To run a test without losing your usual data, stop the platform with `docker compose stop` (do not add `-v`). This also frees the host ports for `tests/paris-stack.test.sh`: it starts its own Compose project (`shoploc-paris-stack-test`) with its own containers and volumes, publishes the same host ports as the platform, and deletes only its own project when it ends.

**Reset everything**

> **Warning:** this deletes all your local data: the databases (accounts, stores, orders) and the uploaded article photos. The downloaded Docker images are kept. Use it only to start again from zero.

```bash
docker compose down -v
```

This command resets the default Lille stack. If you have started Paris, use the Paris overlay as well:

```bash
docker compose -f docker-compose.yml -f docker-compose.paris.yml down -v
```

The Paris overlay requires `USER_PARIS_DB_PASSWORD`, `STORE_PARIS_DB_PASSWORD` and
`ORDER_PARIS_DB_PASSWORD` in `.env`, even when only stopping or resetting the stack.

A reset is also needed to apply a change to `db/init-db.sh`, which only runs when the database volume is created.

## 9. Run the tests of a service

In the repository of a Java service (`user-service`, `store-service`, `order-service`, `notification-analytics-service`):

```bash
./mvnw verify
```

On Windows, use `mvnw.cmd verify`. Docker must be running: the integration tests start their own temporary PostgreSQL with Testcontainers, so the platform does not need to be started.

In `shoploc-frontend`:

```bash
npm ci
npm run lint
npm test
npm run build
```

`npm run dev` starts the front end alone, for development.

## 10. Problems and solutions

| Problem | Likely cause | What to do |
|---|---|---|
| `JWT_SECRET is required` (or another variable) when starting | The variable is empty or missing in `.env` | Fill it in `.env`, then start again |
| `http://localhost:3000` shows 404 | Normal: unknown host | Use `http://lille.shoploc.local:3000` |
| `lille.shoploc.local` cannot be found | The hosts line is missing | Add it (section 2, step 3) |
| Port already in use | Another program uses 3000, 8080–8086 | Stop it, or set `FRONTEND_PORT` in `.env` for the front end |
| A service stays `unhealthy` or restarts | Configuration or database error | `docker compose logs <service>` and read the last error |
| Services answer 401 on login or API calls after a change of `JWT_SECRET` | Tokens signed with the old secret are rejected | Log in again |
| `store-service` answers 401 to internal calls | `INTERNAL_API_KEY` empty, or different between `store-service` and `order-service` | Use the same value for both |
| Flyway reports `Detected applied migration not resolved locally` | The database already holds the demo data (an earlier start used `docker-compose.demo.yml`), but this start is without `docker-compose.demo.yml` | Restart with the same `-f` files as before, or reset with `down -v` (this deletes all local data) |
| Login with the association account fails after you changed `ASSOCIATION_ADMIN_*` in `.env` | The account was created at the first start and is not updated | Use the original values, or reset the local data (section 8: it deletes all your local data) |
| Login with the association account fails with the password of `.env`, although it worked before | The password had to be changed at the first login, so the one of `.env` is no longer valid | Use the new password, or reset the local data (section 8: it deletes all your local data) |
| Permission errors on article photos in the `store-service` logs | The volume was created with other rights | Reset the local data (section 8: it deletes all your local data), then start again |
| Very slow start on Apple Silicon | The images run through emulation | Wait, or allow more memory and CPUs to Docker Desktop |
| Demo accounts do not exist, or the catalogue mixes demo and sample products | The platform was started without the demo overlay, or on an old database | Start the demo as described in section 5 (the first start deletes all your local data) |
| You overwrote `.env` | `cp` without `-n` | Recreate it; the values of a running container can be read with `docker inspect` (do not share them) |

## 11. Add a city

For the optional Paris instances, follow [section 7](#7-start-the-optional-paris-services). When adding Paris
to an existing Lille database volume, run `db/ensure-paris-db.sh` as shown there; it creates missing Paris
roles and databases without deleting existing data.

For another city, add its service instances and database credentials to Compose, add its databases to
`db/init-db.sh`, and add a `server` block to `nginx.conf` in `shoploc-frontend`. Update the gateway and city
documentation in the [README](../README.md#gateway-and-cities) as well.