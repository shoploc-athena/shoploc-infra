// GLOP-126: the journey of a merchant, from the sign-up to the public catalogue.
// Each test creates its own merchant and does not depend on the others.
const { test, expect } = require('@playwright/test');
const {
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
    merchantToken,
    registerMerchant,
    rejectMerchant,
    setOpeningHours,
    unpublishArticle,
} = require('../support/api');

const toWithdraw = [];

test.afterEach(async ({ request }) => {
    while (toWithdraw.length > 0) {
        const { token, storeId, articleId } = toWithdraw.pop();
        await unpublishArticle(request, token, storeId, articleId);
    }
});

async function fillRegistrationForm(page, merchant) {
    await page.getByLabel('Prénom', { exact: true }).fill(merchant.firstName);
    await page.getByLabel('Nom', { exact: true }).fill(merchant.lastName);
    await page.getByLabel('Adresse e-mail', { exact: true }).fill(merchant.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(merchant.password);
    await page.getByLabel('Nom du commerce').fill(merchant.storeName);
    await page.getByLabel('Adresse du commerce').fill(merchant.storeAddress);
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click();
}

async function logIn(page, email, password) {
    await page.goto('/login');
    await page.getByLabel('Adresse e-mail', { exact: true }).fill(email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('a merchant goes from the sign-up to an article in the public catalogue', async ({ page, request }) => {
    test.setTimeout(90000);
    const merchant = newMerchant();
    const articleName = `Pain test ${merchant.suffix}`;

    // Sign-up in the interface
    await page.goto('/register/merchant');
    await fillRegistrationForm(page, merchant);
    await expect(page.getByRole('heading', { name: 'Demande d’inscription envoyée' })).toBeVisible();

    // Login before the validation
    await logIn(page, merchant.email, merchant.password);
    await expect(page.locator('#login-error')).toHaveText(
        "Votre demande est en cours de validation par l'association des commerçants.");

    // The association accepts the request
    const requestId = await findRequestId(request, merchant.storeName);
    await acceptMerchant(request, requestId);

    // Login after the validation
    await logIn(page, merchant.email, merchant.password);
    await expect(page).toHaveURL(/\/merchant$/);

    // Store with GPS position, opening hours, article with stock and image
    const token = await merchantToken(request, merchant);
    const store = await createStore(request, token, merchant, { withPosition: true });
    expect(store.status).toBe('ACTIVE');
    expect(Number(store.latitude)).toBeCloseTo(50.640224, 6);
    expect(Number(store.longitude)).toBeCloseTo(3.062451, 6);

    const hours = await setOpeningHours(request, token, store.id);
    const savedHours = await request.get(`${STORE_API}/api/stores/${store.id}/opening-hours`);
    expect(savedHours.ok()).toBeTruthy();
    expect(await savedHours.json()).toHaveLength(hours.length);

    const article = await createArticle(request, token, store.id,
        { name: articleName, priceCents: 420, published: true, initialStock: 5 });
    toWithdraw.push({ token, storeId: store.id, articleId: article.id });
    const image = await addImage(request, token, store.id, article.id);
    expect((await readStock(request, token, store.id, article.id)).availableQuantity).toBe(5);

    // The article is in the public catalogue
    const catalogue = await catalogueOfStore(request, store.id);
    expect(catalogue.content).toHaveLength(1);
    const [item] = catalogue.content;
    expect(item).toMatchObject({
        id: article.id,
        storeId: store.id,
        storeName: merchant.storeName,
        name: articleName,
        priceCents: 420,
        type: 'PRODUCT',
        inStock: true,
    });
    expect(item.images).toHaveLength(1);
    expect(item.images[0].id).toBe(image.id);
    expect(item.images[0].url).toBe(`/api/articles/${article.id}/images/${image.id}`);

    // The image is served through the gateway
    const imageResponse = await request.get(item.images[0].url);
    expect(imageResponse.status()).toBe(200);
    expect(imageResponse.headers()['content-type']).toContain('image/png');

    await page.goto('/');
    await expect(page.getByText(articleName)).toBeVisible();
    await expect(page.getByText(new RegExp(`${articleName}\\s*:\\s*4,20\\s*€`))).toBeVisible();
});

test('an unpublished article is not in the public catalogue', async ({ page, request }) => {
    const { merchant, token } = await createActiveMerchant(request);
    const store = await createStore(request, token, merchant, { withPosition: false });
    const hiddenName = `Article masqué ${merchant.suffix}`;
    const shownName = `Article visible ${merchant.suffix}`;

    const hidden = await createArticle(request, token, store.id,
        { name: hiddenName, priceCents: 300, published: false, initialStock: 3 });
    const hiddenImage = await addImage(request, token, store.id, hidden.id);
    const shown = await createArticle(request, token, store.id,
        { name: shownName, priceCents: 500, published: true, initialStock: 3 });
    toWithdraw.push({ token, storeId: store.id, articleId: shown.id });

    const catalogue = await catalogueOfStore(request, store.id);
    expect(catalogue.content.map((item) => item.name)).toEqual([shownName]);

    const hiddenImageResponse = await request.get(hiddenImage.url);
    expect(hiddenImageResponse.status()).toBe(404);

    await page.goto('/');
    await expect(page.getByText(shownName)).toBeVisible();
    await expect(page.getByText(hiddenName)).toHaveCount(0);
});

test('a refused request shows the reason at login', async ({ page, request }) => {
    const merchant = newMerchant();
    const refusalReason = `Dossier incomplet (${merchant.suffix})`;
    const requestId = await registerMerchant(request, merchant);
    await rejectMerchant(request, requestId, refusalReason);

    await logIn(page, merchant.email, merchant.password);
    await expect(page.locator('#login-error')).toHaveText(`Votre demande a été refusée. Motif : ${refusalReason}`);
});

// The sign-up form does not give the id of the request: it is found by the store name
async function findRequestId(request, storeName) {
    const token = await associationToken(request);
    for (let page = 0; page < 20; page++) {
        const response = await request.get(
            `${USER_API}/api/users/merchant-requests?status=PENDING&page=${page}&size=50`,
            { headers: { Authorization: `Bearer ${token}` } });
        expect(response.status(), 'list of the pending requests').toBe(200);
        const body = await response.json();
        const found = body.content.find((item) => item.storeName === storeName);
        if (found) return found.id;
        if (page + 1 >= body.totalPages) break;
    }
    throw new Error(`No pending request for the store ${storeName}`);
}
