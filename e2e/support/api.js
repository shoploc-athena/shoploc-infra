// Helpers of the merchant journey tests (GLOP-126).
// The preparation steps call the services on their published ports instead of the gateway,
// which limits logins to 5 per minute (GLOP-153). All passwords below are fictitious.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { expect } = require('@playwright/test');

const USER_API = process.env.USER_API || 'http://localhost:8081';
const STORE_API = process.env.STORE_API || 'http://localhost:8080';

const ASSOCIATION_EMAIL = process.env.ASSOCIATION_ADMIN_EMAIL || 'ci-admin@example.org';
const ASSOCIATION_FIRST_PASSWORD = process.env.ASSOCIATION_ADMIN_PASSWORD || 'ci-only-password';
// The association account must change its password at its first login
const ASSOCIATION_NEW_PASSWORD = 'ci-e2e-association-password';

const MERCHANT_PASSWORD = 'ci-e2e-merchant-password';
const IMAGE_PATH = path.join(__dirname, '..', 'fixtures', 'product.png');

function bearer(token) {
    return { Authorization: `Bearer ${token}` };
}

function uniqueSuffix() {
    return `${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
}

async function login(request, email, password) {
    return request.post(`${USER_API}/api/users/auth/login`, { data: { email, password } });
}

// Works for a new database (first login, password change) and after the password was changed
async function associationToken(request) {
    const changed = await login(request, ASSOCIATION_EMAIL, ASSOCIATION_NEW_PASSWORD);
    if (changed.ok()) {
        return (await changed.json()).accessToken;
    }

    const first = await login(request, ASSOCIATION_EMAIL, ASSOCIATION_FIRST_PASSWORD);
    expect(first.status(), 'login of the association account (check ASSOCIATION_ADMIN_EMAIL and ASSOCIATION_ADMIN_PASSWORD)')
        .toBe(200);
    const body = await first.json();
    if (!body.passwordChangeRequired) {
        return body.accessToken;
    }

    const change = await request.post(`${USER_API}/api/users/me/password`, {
        headers: bearer(body.accessToken),
        data: { currentPassword: ASSOCIATION_FIRST_PASSWORD, newPassword: ASSOCIATION_NEW_PASSWORD },
    });
    if (change.ok()) {
        return (await change.json()).accessToken;
    }
    // Another worker changed it at the same time
    const retry = await login(request, ASSOCIATION_EMAIL, ASSOCIATION_NEW_PASSWORD);
    expect(retry.status(), 'login of the association account after the password change').toBe(200);
    return (await retry.json()).accessToken;
}

function newMerchant() {
    const suffix = uniqueSuffix();
    return {
        email: `merchant-${suffix}@example.org`,
        password: MERCHANT_PASSWORD,
        firstName: 'Camille',
        lastName: 'Test',
        storeName: `Commerce test ${suffix}`,
        storeAddress: '12 rue de la Monnaie, 59000 Lille',
        suffix,
    };
}

async function registerMerchant(request, merchant) {
    const { email, password, firstName, lastName, storeName, storeAddress } = merchant;
    const response = await request.post(`${USER_API}/api/users/merchants`, {
        data: { email, password, firstName, lastName, storeName, storeAddress },
    });
    expect(response.status(), 'merchant sign-up').toBe(201);
    return (await response.json()).requestId;
}

async function acceptMerchant(request, requestId) {
    const token = await associationToken(request);
    const response = await request.post(`${USER_API}/api/users/merchant-requests/${requestId}/accept`, {
        headers: bearer(token),
    });
    expect(response.ok(), 'acceptance of the merchant request').toBeTruthy();
}

async function rejectMerchant(request, requestId, refusalReason) {
    const token = await associationToken(request);
    const response = await request.post(`${USER_API}/api/users/merchant-requests/${requestId}/reject`, {
        headers: bearer(token),
        data: { refusalReason },
    });
    expect(response.ok(), 'refusal of the merchant request').toBeTruthy();
}

async function merchantToken(request, merchant) {
    const response = await login(request, merchant.email, merchant.password);
    expect(response.status(), 'login of the accepted merchant').toBe(200);
    const body = await response.json();
    expect(body.passwordChangeRequired, 'a merchant chooses their own password').toBe(false);
    return body.accessToken;
}

async function createActiveMerchant(request) {
    const merchant = newMerchant();
    const requestId = await registerMerchant(request, merchant);
    await acceptMerchant(request, requestId);
    return { merchant, token: await merchantToken(request, merchant) };
}

async function createStore(request, token, merchant, { withPosition }) {
    const data = {
        name: merchant.storeName,
        description: 'Commerce créé par un test de bout en bout',
        address: merchant.storeAddress,
    };
    if (withPosition) {
        data.latitude = 50.640224;
        data.longitude = 3.062451;
    }
    const response = await request.post(`${STORE_API}/api/stores`, { headers: bearer(token), data });
    expect(response.status(), 'creation of the store').toBe(201);
    return response.json();
}

async function setOpeningHours(request, token, storeId) {
    const ranges = [
        { dayOfWeek: 1, openTime: '09:00', closeTime: '12:30' },
        { dayOfWeek: 1, openTime: '14:00', closeTime: '19:00' },
        { dayOfWeek: 2, openTime: '09:00', closeTime: '19:00' },
        { dayOfWeek: 3, openTime: '09:00', closeTime: '19:00' },
        { dayOfWeek: 4, openTime: '09:00', closeTime: '19:00' },
        { dayOfWeek: 5, openTime: '09:00', closeTime: '19:00' },
        { dayOfWeek: 6, openTime: '09:00', closeTime: '13:00' },
    ];
    const response = await request.put(`${STORE_API}/api/stores/${storeId}/opening-hours`, {
        headers: bearer(token),
        data: ranges,
    });
    expect(response.status(), 'opening hours').toBe(200);
    return ranges;
}

async function createArticle(request, token, storeId, { name, priceCents, published, initialStock }) {
    const response = await request.post(`${STORE_API}/api/stores/${storeId}/articles`, {
        headers: bearer(token),
        data: { name, description: 'Article créé par un test de bout en bout', priceCents, type: 'PRODUCT', published, initialStock },
    });
    expect(response.status(), 'creation of the article').toBe(201);
    return response.json();
}

async function addImage(request, token, storeId, articleId) {
    const response = await request.post(`${STORE_API}/api/stores/${storeId}/articles/${articleId}/images`, {
        headers: bearer(token),
        multipart: {
            file: { name: 'product.png', mimeType: 'image/png', buffer: fs.readFileSync(IMAGE_PATH) },
        },
    });
    expect(response.status(), 'upload of the image').toBe(201);
    return response.json();
}

async function readStock(request, token, storeId, articleId) {
    const response = await request.get(`${STORE_API}/api/stores/${storeId}/articles/${articleId}/stock`, {
        headers: bearer(token),
    });
    expect(response.status(), 'reading of the stock').toBe(200);
    return response.json();
}

async function catalogueOfStore(request, storeId) {
    const response = await request.get(`${STORE_API}/api/products?storeId=${storeId}&size=50`);
    expect(response.status(), 'public catalogue').toBe(200);
    return response.json();
}

// The interface shows the first 20 articles: withdrawing the articles of the tests keeps them out of it
async function unpublishArticle(request, token, storeId, articleId) {
    const list = await request.get(`${STORE_API}/api/stores/${storeId}/articles?page=0&size=50`, {
        headers: bearer(token),
    });
    if (!list.ok()) return;
    const article = (await list.json()).content.find((item) => item.id === articleId);
    if (!article || !article.published) return;
    await request.put(`${STORE_API}/api/stores/${storeId}/articles/${articleId}`, {
        headers: bearer(token),
        data: {
            name: article.name,
            description: article.description,
            priceCents: article.priceCents,
            published: false,
            version: article.version,
        },
    });
}

module.exports = {
    STORE_API,
    USER_API,
    acceptMerchant,
    addImage,
    associationToken,
    catalogueOfStore,
    createActiveMerchant,
    createArticle,
    createStore,
    newMerchant,
    readStock,
    registerMerchant,
    rejectMerchant,
    setOpeningHours,
    uniqueSuffix,
    unpublishArticle,
    merchantToken,
};
