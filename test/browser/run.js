/* eslint-disable no-console */
/* global window */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const entryFile = path.resolve(__dirname, 'entry.js');
const bundleFile = path.resolve(__dirname, 'bundle.js');
const htmlFile = path.resolve(__dirname, 'index.html');
const fsStubFile = path.resolve(__dirname, 'fs-stub.js');

async function runBrowserTests() {
  await esbuild.build({
    entryPoints: [entryFile],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    outfile: bundleFile,
    alias: {
      fs: fsStubFile,
    },
  });

  const launchOptions = {
    headless: true,
  };
  if (process.env.PLAYWRIGHT_CHANNEL) {
    launchOptions.channel = process.env.PLAYWRIGHT_CHANNEL;
  }

  let browser;
  try {
    browser = await chromium.launch(launchOptions);
  } catch (err) {
    const target = launchOptions.channel
      ? `browser channel "${launchOptions.channel}"`
      : 'bundled Chromium';
    throw new Error(`Failed to launch ${target}: ${err.message}`);
  }

  const consoleErrors = [];
  try {
    const page = await browser.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    await page.goto(pathToFileURL(htmlFile).href);
    await page.waitForFunction(
      () => window.mochaResult && window.mochaResult.done,
      { timeout: 15000 },
    );

    const result = await page.evaluate(() => window.mochaResult);
    console.log(
      `Browser tests finished: ${result.passes} passing, ${result.failures} failing`,
    );
    if (result.errors.length > 0) {
      console.error('Test failures:', JSON.stringify(result.errors, null, 2));
    }
    if (consoleErrors.length > 0) {
      console.error('Console errors:', JSON.stringify(consoleErrors, null, 2));
    }
    if (result.failures > 0 || consoleErrors.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    if (fs.existsSync(bundleFile)) {
      fs.unlinkSync(bundleFile);
    }
  }
}

runBrowserTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
