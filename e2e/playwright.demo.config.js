// Tests that need the demo data (docker-compose.demo.yml), such as the cart and the orders of the demo customer.
// Run them with `npm run test:demo`; `npm test` runs the other tests, on a platform without the demo data.
const { defineConfig } = require('@playwright/test');
const config = require('./playwright.config');

module.exports = defineConfig({
    ...config,
    testDir: './demo',
    workers: 1,
});
