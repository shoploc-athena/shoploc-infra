const { test, expect } = require('@playwright/test');

test('the gateway routes each API prefix to its service', async ({ request }) => {
    // The gateway's own errors are HTML or 502/503/504: anything else means a Java service replied.
    for (const path of ['/api/products', '/api/stores', '/api/users', '/api/orders']) {
        const response = await request.get(path);
        const contentType = response.headers()['content-type'] ?? '';
        expect(contentType, path).not.toContain('text/html');
        expect(response.status(), path).toBeLessThan(502);
    }
});

test('an unknown host gets a 404 from the gateway', async ({ request, baseURL }) => {
    const url = new URL('/api/products', baseURL);
    url.hostname = 'paris.shoploc.local';
    const response = await request.get(url.toString());
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('text/html');
});