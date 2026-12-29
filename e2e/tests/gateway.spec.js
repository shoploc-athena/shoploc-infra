const { test, expect } = require('@playwright/test');
const http = require('node:http');
const https = require('node:https');

test('the gateway routes each API prefix to its service', async ({ request }) => {
    // The gateway's own errors are HTML or 502/503/504: anything else means a Java service replied.
    for (const path of ['/api/products', '/api/stores', '/api/users', '/api/orders']) {
        const response = await request.get(path);
        const contentType = response.headers()['content-type'] ?? '';
        expect(contentType, path).not.toContain('text/html');
        expect(response.status(), path).toBeLessThan(502);
    }
});

/**
 * GET on the gateway of BASE_URL (same protocol, host and port) with another Host header.
 * A browser and Playwright's request client do not let a test choose the Host header, so this uses Node's own client.
 */
function getWithHost(baseURL, path, host) {
    const target = new URL(baseURL);
    const client = target.protocol === 'https:' ? https : http;
    const defaultPort = target.protocol === 'https:' ? 443 : 80;
    return new Promise((resolve, reject) => {
        const outgoing = client.get({
            hostname: target.hostname.replace(/^\[|\]$/g, ''),
            port: target.port || defaultPort,
            path,
            headers: { Host: host },
        }, incoming => {
            incoming.resume();
            resolve(incoming);
        });
        outgoing.on('error', reject);
    });
}

test('an unknown host gets a 404 from the gateway', async ({ baseURL }) => {
    const response = await getWithHost(baseURL, '/api/products', 'unknown.shoploc.invalid');
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/html');
});
