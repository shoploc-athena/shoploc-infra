const { test, expect } = require('@playwright/test');
const http = require('node:http');

test('the gateway routes each API prefix to its service', async ({ request }) => {
    // The gateway's own errors are HTML or 502/503/504: anything else means a Java service replied.
    for (const path of ['/api/products', '/api/stores', '/api/users', '/api/orders']) {
        const response = await request.get(path);
        const contentType = response.headers()['content-type'] ?? '';
        expect(contentType, path).not.toContain('text/html');
        expect(response.status(), path).toBeLessThan(502);
    }
});

test('an unknown host gets a 404 from the gateway', async ({ baseURL }) => {
    const url = new URL(baseURL);
    const response = await new Promise((resolve, reject) => {
        const outgoing = http.get({
            hostname: '127.0.0.1',
            port: url.port || '80',
            path: '/api/products',
            headers: { Host: 'unknown.shoploc.invalid' },
        }, incoming => {
            incoming.resume();
            resolve(incoming);
        });
        outgoing.on('error', reject);
    });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/html');
});