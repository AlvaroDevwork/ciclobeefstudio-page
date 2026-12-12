# Project Overview

## Current Project

CicloBeef Studio is a multi-product e-commerce brand with curated products and collections. Signature Art and Collection 001 retain the studio's cultural and visual identity as one part of a broader catalog.

The customer-facing storefront at [ciclobeefstudio.com](https://ciclobeefstudio.com/) uses static HTML, CSS, and JavaScript delivered through GitHub Pages. Shopify is the commerce system of record for the current catalog, product options, shared cart, and Shopify-hosted checkout. Available payment options are determined at checkout.

## Customer Experience

Customers browse product families in the Studio Store, choose the options available for a specific product, add items to the Shopify-backed cart, and proceed to Shopify-hosted checkout. Custom, trade, bulk, and special enquiries are a secondary path.

Product formats and variants differ by item. Signature Art dimensions do not define the entire catalog.

## Engineering Scope

The repository contains the static storefront, local QA assets, documentation, and GitHub Actions validation and release workflows. Releases use a manually selected commit SHA followed by automated validation, build, and publication. Storefront API / GraphQL, CBS Cart, and Meta measurement modernization remain development work rather than the production commerce authority.

For the detailed current commercial model and its source-of-truth boundaries, see [Current Commerce Model](business/current-commerce-model.md). Older Basic Landing documents record an earlier quote-led stage and are retained as history.
