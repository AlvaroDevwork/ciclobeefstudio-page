# CicloBeef Studio

**Transforming Culture**

CicloBeef Studio is a multi-category, multi-product e-commerce platform delivered as a JavaScript-driven static storefront through GitHub Pages. Shopify is the commerce system of record for catalog data, product-specific options, the current cart integration, and Shopify-hosted checkout. This repository also contains local QA automation and GitHub Actions workflows for strict site validation and manually selected, SHA-pinned releases. Storefront API/CBS Cart and Meta measurement modernization remain separate development work.

## Production Website

https://ciclobeefstudio.com/

## Release

Git tags record repository release milestones. The `package.json` version is Node/npm tooling metadata and is not used to select a deployment. Production deployment requires a manually selected commit SHA rather than a tag.

## Platform Overview

Native browser JavaScript implements the primary storefront application logic, including catalog presentation and commerce interactions. HTML provides the semantic document shell; CSS provides responsive presentation and layout. "Static" describes how GitHub Pages delivers the built assets, not the amount of JavaScript running in the browser. This repository does not run a storefront application server, and Shopify does not host the public frontend.

## Commerce Architecture

### Production

The public site at [ciclobeefstudio.com](https://ciclobeefstudio.com/) is a JavaScript-driven static storefront delivered through GitHub Pages. Shopify is the commerce system of record for the customer-facing catalog and purchase flow. The catalog spans multiple categories and products: customers browse products, select product-specific options through the Shopify Buy Button interface, use its shared cart, and continue to Shopify-hosted checkout. The checkout presents PayPal and eligible card-payment options through PayPal; the options available to each customer are determined at checkout.

Custom, trade, bulk, and special requests can be discussed directly with the studio. This enquiry path is separate from the public product and checkout flow.

### In Development

A Shopify Storefront API (GraphQL) client, CBS Cart, and variant composer exist as local QA work. Their public customer cutover has not occurred; the Buy Button remains the customer-facing cart authority. Separate AD06 feature worktrees contain Meta measurement and consent modernization work.

### Not Production-Certified

The Storefront API/CBS Cart cutover, Purchase CAPI, a complete Pixel/CAPI event pipeline, and end-to-end purchase attribution are not certified as production capabilities.

## Catalog and Product Model

The customer-facing catalog is organized into categories with multiple products. Products can have different variants and configuration choices, such as size, color, finish, or other options. Shopify product data determines which options are currently purchasable; no format or dimension applies to the entire catalog.

## Technology Stack

The repository currently uses the following technologies. Native JavaScript is the primary storefront application logic; HTML supplies semantic structure and CSS supplies responsive presentation.

- HTML
- CSS
- Vanilla JavaScript
- MkDocs
- Material for MkDocs
- GSAP
- ScrollTrigger
- Sharp
- Node.js
- npm
- Git
- GitHub
- GitHub Actions
- GitHub Pages
- Shopify Buy Button SDK
- Playwright (local end-to-end tests)

## Technical Architecture

### Production Delivery

The JavaScript-driven storefront runs in the browser from static assets in `docs/`; it is not a single-page framework application. MkDocs builds the storefront root and documentation pages from `docs/` into `site/`, which GitHub Pages serves at the custom domain. JavaScript implements application behavior after delivery, while HTML and CSS provide structure and presentation.

### Build, CI, and QA

Node/npm scripts synchronize vendor assets and rebuild frontend assets. The pull-request GitHub Actions workflow installs Python dependencies and runs a strict MkDocs build. Separate local scripts, Node tests, and Playwright suites cover commerce and page behavior; they are not part of that PR workflow, and their presence does not certify a current all-tests-passing result.

### Commerce and Measurement Boundary

The customer-facing catalog mounts Shopify Buy Button components and uses their shared cart. Storefront API/GraphQL, CBS Cart, and the variant composer are restricted to local QA rather than a public cart cutover. Meta measurement and consent modernization are separate AD06 feature work; this branch does not establish a production-certified Pixel, consent runtime, or Purchase CAPI pipeline.

### Engineering Decisions

- The storefront is built from static source and served by GitHub Pages; Shopify hosts checkout and payment collection.
- Local Node and browser QA assets cover site and commerce behavior; the release workflow separately validates the generated publication boundary.
- A person selects the exact release commit before automated build and publication; separate Git worktrees preserve ongoing feature work.

## Production and Development Status

These labels describe the current public or release path shown by the repository. Existing tests do not establish a current passing result.

| Capability | Status | Boundary |
| --- | --- | --- |
| Static storefront and GitHub Pages | PRODUCTION | Customer-facing site and published static output. |
| MkDocs build | PRODUCTION | Builds the storefront root and documentation for Pages. |
| Shopify Buy Button and shared cart | PRODUCTION | Customer-facing product options and cart authority. |
| Shopify-hosted checkout | PRODUCTION | Checkout handoff is hosted by Shopify. |
| Release workflow and approval | PRODUCTION | A person selects an exact `release_sha`; validation, build, and publication then run automatically. |
| Storefront API / GraphQL | DEVELOPMENT | Client and isolated QA work; no public commerce cutover. |
| CBS Cart and variant composer | DEVELOPMENT | Local QA only; Buy Button remains the public cart. |
| QA automation integration | PARTIALLY_IMPLEMENTED | Node and Playwright tests exist, but PR CI currently runs only the strict MkDocs build. |
| Current full QA and Playwright pass | NOT_CERTIFIED | No fresh suite-wide passing result is established here. |
| AD06 Meta measurement and consent modernization | DEVELOPMENT | Separate feature worktrees; not the public runtime authority of this branch. |
| Purchase CAPI | DOCUMENTED_ONLY | Mentioned as a future capability; no CAPI runtime is demonstrated in this branch. |
| End-to-end purchase attribution | NOT_CERTIFIED | A complete production Pixel/CAPI pipeline is not established. |

## Repository Structure

- `docs/` - Public site source, documentation pages, scripts, styles and production assets.
- `docs/assets/` - Images, social preview assets, CSS extras and JavaScript assets used by the site.
- `docs/integrations/` - Integration documentation currently included in MkDocs navigation.
- `docs/business/`, `docs/technical/`, `docs/audits/`, `docs/ai-log/` - Project documentation and audit records.
- `.github/workflows/` - GitHub Actions workflows for PR validation and manual GitHub Pages deployment.
- `scripts/` - Node.js asset pipeline, QA, and publication-boundary scripts.
- `overrides/` - MkDocs theme override files.
- `assets-source/` - Source asset workspace used by the local asset pipeline.
- `mkdocs.yml` - MkDocs site configuration.
- `requirements.txt` - Python dependencies used by CI and local MkDocs builds.
- `package.json` - npm scripts and frontend asset dependencies.

## Local Setup

Install Node.js dependencies:

```bash
npm ci
```

Install Python dependencies in a virtual environment:

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Build the MkDocs site:

```bash
.venv/bin/python -m mkdocs build --strict
```

Serve the MkDocs site locally:

```bash
.venv/bin/python -m mkdocs serve
```

## Frontend Asset Pipeline

The npm scripts currently defined in `package.json` are:

```bash
npm run vendor:sync
npm run assets:build
npm run build:frontend-assets
```

`npm run build:frontend-assets` runs the vendor synchronization script and then rebuilds frontend assets.

## Validation

Pull request CI installs `requirements.txt` and runs only the strict MkDocs build:

```bash
python -m mkdocs build --strict
```

Additional QA is available for local runs:

```bash
npm run qa:idempotency
npm run qa:cart-regression
npm run qa:product-options
npm run qa:variant-composer-static
node --test tests/idempotency/*.test.mjs tests/commerce/*.test.mjs tests/publication/*.test.mjs
npm run qa:e2e
```

The Node suites use local fixtures and mocks; the publication test exercises the release boundary validator. Playwright uses a local MkDocs server and requires installed Node and Python dependencies plus a browser. The release workflow runs the publication boundary check on the built site. These suites are not all PR CI gates, and their existence does not establish a current full-suite pass or certify a live purchase flow.

Local release validation should also run:

```bash
npm ci
npm run build:frontend-assets
.venv/bin/python -m mkdocs build --strict
```

## Branching

- `main` contains production release history.
- `develop` contains integrated work prepared for the next release cycle.
- `feature/*` branches are used for isolated feature work.
- `release/*` branches prepare versioned production releases.
- `hotfix/*` branches are created from `main` for controlled production corrections and then synchronized back into `develop`.

## Deployment

Production deployment starts with a manual GitHub Actions `workflow_dispatch` using an exact 40-character lowercase `release_sha`. The workflow validates the SHA, checks out and verifies that commit, installs Python 3.12 dependencies, runs `mkdocs build --strict` and the publication-boundary check, then publishes `site/` to the `gh-pages` branch. The build and publication steps are automated after the manual release trigger.

Repository history shows merged feature, release, and hotfix work. Isolated Git worktrees keep ongoing feature changes separate from this documentation branch; this is a working practice, not an automated branch policy. The release workflow checks the selected commit and publication artifact, while selecting an approved SHA and reviewing the result remain human responsibilities. No automated rollback or documented rollback runbook is established here.

## Custom Domain

Production uses:

```text
ciclobeefstudio.com
```

The GitHub Pages deployment workflow preserves this custom domain by writing the Pages `CNAME` during deployment.

## Status

Active production project.

## Maintainer

CicloBeef Studio.
