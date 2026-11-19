// Playwright in Docker (e2e/run.sh) against a B2C Commerce sandbox's SFRA storefront: SANDBOX_URL is the site's base
// URL (…/on/demandware.store/Sites-RefArch-Site/en_US). The IRIOS Media scripts are served by the simulator.
export default {
  testMatch: "*.spec.mjs",
  // consent-sfra needs the site in "sfra" consent mode, flow in "always": run each one alone (E2E_SPEC=…)
  workers: 1,
  reporter: "line",
  timeout: 90000,
  use: { baseURL: process.env.SANDBOX_URL, screenshot: "only-on-failure" },
  outputDir: process.env.E2E_OUTPUT || "test-results",
};
