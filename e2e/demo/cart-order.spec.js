// Cart and checkout through the gateway, like the frontend: gateway -> order-service -> store-service -> PostgreSQL.
//
// These tests need the demo data (docker-compose.demo.yml): user-service has no customer sign-up, so the demo
// customer of Lille is the only CUSTOMER account (doc/DEMO.md). Run them with `npm run test:demo`.
//
// - The tests share the cart of this customer, so they run one after the other and each one starts by emptying it.
// - Each test reads the prices and the stock it needs before acting, so the tests can run again on the same data.
//   An order keeps its stock reserved: after about twenty runs, reset the demo data (`down -v`, doc/RUN.md).
// - The API has no route to list orders or reservations, so the tests count rows in the databases with
//   `docker compose exec`: run them from this repository, on the platform started from it.
//
// Not covered, because the platform cannot provoke these failures (GLOP-99): the release of a reservation is tried
// once, so a failed release leaves the stock reserved without an order; after a timeout, the release can reach
// store-service before the delayed reservation, which then stays without an order.
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const CUSTOMER = { email: 'client.lille@shoploc.example', password: 'ShopLoc-Demo-2026' };
const CUSTOMER_ID = '00000000-0000-4000-8000-110000000001';
const BAKERY = '00000000-0000-4000-8000-120000000001'; // Le Fournil des Flandres
const GROCERY = '00000000-0000-4000-8000-120000000002'; // L'Épicerie Verte
const ARTICLES = {
    baguette: { storeId: BAKERY, id: '00000000-0000-4000-8000-130000000011' },
    countryBread: { storeId: BAKERY, id: '00000000-0000-4000-8000-130000000012' },
    beer: { storeId: GROCERY, id: '00000000-0000-4000-8000-130000000023' },
    eggs: { storeId: GROCERY, id: '00000000-0000-4000-8000-130000000025' },
};

test.describe.configure({ mode: 'serial' });

/** Requests of the demo customer, with their token. */
let customer;

test.beforeAll(async ({ playwright }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL;
    // One login for the whole file: the gateway accepts only a few quick login attempts (GLOP-153)
    const anonymous = await playwright.request.newContext({ baseURL });
    const login = await anonymous.post('/api/users/auth/login', { data: CUSTOMER });
    expect(login.status(), 'login of the demo customer').toBe(200);
    const { accessToken } = await login.json();
    await anonymous.dispose();
    customer = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
    });
});

test.afterAll(async () => {
    await customer?.dispose();
});

/** Name and price of an article, as the public catalogue gives them. */
async function catalogueArticle({ storeId, id }) {
    const response = await customer.get(`/api/products?storeId=${storeId}&size=100`);
    expect(response.status(), 'catalogue').toBe(200);
    const article = (await response.json()).content.find((item) => item.id === id);
    expect(article, `article ${id} in the catalogue`).toBeDefined();
    return article;
}

async function stockOf({ storeId, id }) {
    const response = await customer.get(`/api/stores/${storeId}/articles/${id}/stock`);
    expect(response.status(), 'stock').toBe(200);
    const { availableQuantity, reservedQuantity } = await response.json();
    return { availableQuantity, reservedQuantity };
}

async function cart() {
    const response = await customer.get('/api/cart');
    expect(response.status(), 'cart').toBe(200);
    return response.json();
}

async function emptyCart() {
    for (const item of (await cart()).items) {
        const response = await customer.delete(`/api/cart/items/${item.articleId}`);
        expect(response.status(), 'remove from the cart').toBe(200);
    }
    expect((await cart()).items).toEqual([]);
}

async function addToCart({ storeId, id }, quantity) {
    const response = await customer.post('/api/cart/items', { data: { storeId, articleId: id, quantity } });
    expect(response.status(), `add ${id} to the cart`).toBe(200);
}

/** The order request: one pickup slot per store, at least 30 minutes ahead (shoploc.orders.min-lead-minutes). */
function orderRequest(storeIds) {
    const start = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    return {
        slots: storeIds.map((storeId) => ({
            storeId,
            pickupSlotStart: start.toISOString(),
            pickupSlotEnd: end.toISOString(),
        })),
        paymentMode: 'ON_SITE',
    };
}

/** Runs a query that returns one row of numbers, in a database of the platform. */
function countRow(database, sql) {
    const output = execFileSync(
        'docker',
        ['compose', 'exec', '-T', 'db', 'sh', '-c', `psql -U "$POSTGRES_USER" -d ${database} -tAc "${sql}"`],
        { cwd: path.resolve(__dirname, '..', '..'), encoding: 'utf8' },
    );
    return output.trim().split('|').map(Number);
}

/** Checkouts and orders saved for the demo customer in order-service. */
function savedRows() {
    const [checkouts, orders] = countRow('order_lille',
        `SELECT (SELECT count(*) FROM order_checkout WHERE customer_id = '${CUSTOMER_ID}'),`
        + ` (SELECT count(*) FROM customer_order WHERE customer_id = '${CUSTOMER_ID}')`);
    return { checkouts, orders };
}

/** Reservations of an article that store-service released. */
function releasedReservations({ id }) {
    const [released] = countRow('store_lille',
        `SELECT count(*) FROM stock_reservation WHERE article_id = '${id}' AND status = 'RELEASED'`);
    return released;
}

test('without a valid token, the cart and order routes answer 401', async ({ request }) => {
    const { storeId, id } = ARTICLES.baguette;
    const calls = [
        ['GET', '/api/cart'],
        ['POST', '/api/cart/items', { storeId, articleId: id, quantity: 1 }],
        ['PUT', `/api/cart/items/${id}`, { quantity: 2 }],
        ['DELETE', `/api/cart/items/${id}`],
        ['POST', '/api/orders', orderRequest([storeId])],
    ];
    for (const [method, url, data] of calls) {
        const response = await request.fetch(url, { method, data });
        expect(response.status(), `${method} ${url} without a token`).toBe(401);
    }
    for (const [method, url, data] of [calls[0], calls[4]]) {
        const response = await request.fetch(url, { method, data, headers: { Authorization: 'Bearer not-a-token' } });
        expect(response.status(), `${method} ${url} with an invalid token`).toBe(401);
    }
});

test('a cart of two stores gives one order per store, at the catalogue prices', async () => {
    await emptyCart();
    const lines = [
        { article: await catalogueArticle(ARTICLES.baguette), quantity: 2 },
        { article: await catalogueArticle(ARTICLES.beer), quantity: 1 },
    ];
    const stockBefore = [];
    for (const { article } of lines) {
        stockBefore.push(await stockOf(article));
    }
    const rowsBefore = savedRows();

    for (const { article, quantity } of lines) {
        await addToCart(article, quantity);
    }
    const response = await customer.post('/api/orders', { data: orderRequest([BAKERY, GROCERY]) });
    expect(response.status(), 'order').toBe(201);
    const checkout = await response.json();

    // One order per store, priced by the catalogue: the request sends no price
    expect(checkout.orders.map((order) => order.storeId).sort()).toEqual([BAKERY, GROCERY].sort());
    for (const { article, quantity } of lines) {
        const order = checkout.orders.find((item) => item.storeId === article.storeId);
        expect(order.lines).toHaveLength(1);
        expect(order.lines[0]).toMatchObject({
            articleId: article.id,
            label: article.name,
            unitPriceCents: article.priceCents,
            quantity,
            lineTotalCents: article.priceCents * quantity,
        });
        expect(order.totalCents).toBe(article.priceCents * quantity);
        expect(order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'TO_PAY' });
        expect(order.pickupCode).toMatch(/^\d{6}$/);
    }
    expect(checkout.totalCents).toBe(lines.reduce((sum, { article, quantity }) => sum + article.priceCents * quantity, 0));

    // The stock of each article is reserved in store-service
    for (const [index, { article, quantity }] of lines.entries()) {
        expect(await stockOf(article), article.name).toEqual({
            availableQuantity: stockBefore[index].availableQuantity - quantity,
            reservedQuantity: stockBefore[index].reservedQuantity + quantity,
        });
    }

    // The cart is empty and the database holds one checkout with its two orders
    expect(await cart()).toMatchObject({ items: [], totalCents: 0 });
    expect(savedRows()).toEqual({ checkouts: rowsBefore.checkouts + 1, orders: rowsBefore.orders + 2 });
});

test('an article out of stock refuses the whole checkout and leaves no order', async () => {
    await emptyCart();
    const bread = await catalogueArticle(ARTICLES.countryBread);
    const eggs = await catalogueArticle(ARTICLES.eggs);
    const breadBefore = await stockOf(bread);
    const eggsBefore = await stockOf(eggs);
    const rowsBefore = savedRows();
    const releasedBefore = releasedReservations(bread);

    // order-service reads the cart by store id: the bakery is reserved first, then released when the eggs fail
    await addToCart(bread, 1);
    await addToCart(eggs, eggsBefore.availableQuantity + 1);
    const response = await customer.post('/api/orders', { data: orderRequest([BAKERY, GROCERY]) });
    expect(response.status(), 'order').toBe(409);
    expect(await response.json()).toMatchObject({ code: 'INSUFFICIENT_STOCK', articleIds: [eggs.id] });

    // The reservation of the bakery was made, then released (compensation)
    expect(releasedReservations(bread), 'released reservations of the bakery').toBe(releasedBefore + 1);

    // Nothing is left: no reserved stock, no checkout, no order; the cart is kept so the customer can fix it
    expect(await stockOf(bread), 'stock of the bakery').toEqual(breadBefore);
    expect(await stockOf(eggs), 'stock of the grocery').toEqual(eggsBefore);
    expect(savedRows()).toEqual(rowsBefore);
    const items = (await cart()).items.map(({ articleId, quantity }) => ({ articleId, quantity }));
    expect(items).toEqual([
        { articleId: bread.id, quantity: 1 },
        { articleId: eggs.id, quantity: eggsBefore.availableQuantity + 1 },
    ]);

    await emptyCart();
});
