const { test, expect } = require('@playwright/test');
const { STORE_API } = require('../support/api');

test('the frontend displays the catalogue from store-service', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'ShopLoc' })).toBeVisible();
    await expect(page.getByText('Baguette')).toBeVisible();
    await expect(page.getByText('Fromage de chèvre')).toBeVisible();
});

test('the frontend displays the prices from the amounts in cents', async ({ page }) => {
    await page.goto('/');
    // \s also matches the special space before the euro sign
    await expect(page.getByText(/Baguette\s*:\s*1,10\s*€/)).toBeVisible();
    await expect(page.getByText(/Fromage de chèvre\s*:\s*6,50\s*€/)).toBeVisible();
});

test('store-service returns the catalogue', async ({ request }) => {
    const response = await request.get(`${STORE_API}/api/products`);
    expect(response.ok()).toBeTruthy();

    // Since GLOP-142, the API returns a Spring "Page":
    // { content: [...articles], totalPages, totalElements, ... }
    // The list of articles is in "content", not at the root.
    const page = await response.json();
    expect(Array.isArray(page.content)).toBeTruthy();
    expect(page.content.length).toBeGreaterThan(0);
});

test('each article of the catalogue follows the current contract', async ({ request }) => {
    const response = await request.get(`${STORE_API}/api/products`);
    const { content } = await response.json();

    for (const article of content) {
        expect(typeof article.id, 'id').toBe('string');
        expect(typeof article.storeId, 'storeId').toBe('string');
        expect(typeof article.storeName, 'storeName').toBe('string');
        expect(typeof article.name, 'name').toBe('string');
        expect(Number.isInteger(article.priceCents), `priceCents of ${article.name}`).toBeTruthy();
        expect(article.priceCents).toBeGreaterThanOrEqual(0);
        expect(['PRODUCT', 'SERVICE']).toContain(article.type);
        expect(typeof article.inStock, 'inStock').toBe('boolean');
        expect(Array.isArray(article.images), `images of ${article.name}`).toBeTruthy();
        for (const image of article.images) {
            expect(image.url).toBe(`/api/articles/${article.id}/images/${image.id}`);
        }
    }

    const baguette = content.find((article) => article.name === 'Baguette');
    expect(baguette?.priceCents).toBe(110);
    expect(baguette?.inStock).toBe(true);
});
