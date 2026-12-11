const { test, expect } = require('@playwright/test');

test('the frontend displays the catalogue from store-service', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'ShopLoc' })).toBeVisible();
    await expect(page.getByText('Baguette')).toBeVisible();
    await expect(page.getByText('Fromage de chèvre')).toBeVisible();
});

test('store-service returns the catalogue', async ({ request }) => {
    const response = await request.get('http://localhost:8080/api/products');
    expect(response.ok()).toBeTruthy();

    // Since GLOP-142, the API returns a Spring "Page":
    // { content: [...articles], totalPages, totalElements, ... }
    // The list of articles is in "content", not at the root.
    const page = await response.json();
    expect(Array.isArray(page.content)).toBeTruthy();
    expect(page.content.length).toBeGreaterThan(0);
});