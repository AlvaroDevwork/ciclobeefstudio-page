# CicloBeef Studio — Current Commerce Model

## 1. Status and Authority

This document describes the current repository-supported commercial architecture. It is the detailed current business-model reference; README.md gives the concise repository overview. Payment availability and purchasable options are ultimately determined by the checkout and Shopify product data presented to the customer.

## 2. Business Model

CicloBeef Studio is a multi-product e-commerce brand offering curated products and collections. Signature Art and Collection 001 are product and editorial families within the broader store, not the whole business. The catalog includes different product types, including art, decor, faith-oriented items, seasonal items, and apparel; these examples are not an exhaustive or fixed catalog.

## 3. Customer-Facing Storefront

Customers use [ciclobeefstudio.com](https://ciclobeefstudio.com/). Its frontend is static HTML, CSS, and JavaScript delivered through GitHub Pages. GitHub Pages does not provide the commerce backend, and this repository does not serve a storefront application server.

## 4. Commerce Backend / System of Record

Shopify is the commerce system of record for product and catalog data, available variants and configurations, the current production cart integration, and the hosted checkout and order/payment commerce flow. The public storefront integrates Shopify Buy Button product interfaces and their shared cart.

## 5. Catalog Model

The Studio Store presents multiple curated product families and product types. Catalog membership can change; this business model does not assign a permanent product count. Current customer-facing product data and options take precedence over older audit snapshots.

## 6. Product-Specific Options

Sizes, colors, finishes, configurations, plug types, quantities, and other variant choices depend on the product. Shopify product metadata determines current purchasable choices. No three-size rule applies to the whole store. The documented 50 × 70, 60 × 90, and 70 × 100 cm formats concern relevant Signature Frame and Signature Acrylic variants only.

## 7. Customer Purchase Flow

Visitor → GitHub Pages storefront → Shopify-backed catalog and product options → current shared Shopify Buy Button cart → Shopify-hosted checkout → payment option presented at checkout → order. Custom application code in this repository does not process the payment.

## 8. Checkout and Payments

The production checkout presents PayPal and eligible credit or debit card options through the available PayPal checkout experience. Specific options depend on the checkout shown to the customer. This document does not assert that Shopify Payments, Stripe, Wise, or bank transfer are production payment methods.

## 9. Custom / Special Enquiries

Customers may contact the studio about custom, bulk, trade, or special requests. This supplements the public purchase flow; it is not the primary commerce model.

## 10. Production vs Development Boundaries

**Production:** GitHub Pages storefront, Shopify-backed catalog and Buy Button product interfaces, shared Buy Button cart, and Shopify-hosted checkout with payment options presented there.

**Development or not production-certified:** Storefront API / GraphQL migration, CBS Cart cutover, Meta measurement and consent modernization, Purchase CAPI, and complete purchase attribution. Local QA implementation does not establish a public cutover or production certification.

## 11. Historical Model Supersession

The June 2026 Basic Landing documents describe an earlier wall-art-focused, quote-led commercial stage. They remain historical engineering and business records; they do not define the current production purchase model. Stage-specific product audits likewise record their dated observations rather than a permanent catalog count.

## 12. Source-of-Truth Rules

1. Current customer-facing runtime and checkout behavior govern what customers can use.
2. Shopify product and variant data govern purchasable catalog options.
3. README.md summarizes the current repository and production boundaries.
4. This document details the current business model.
5. Stage, audit, changelog, and AI-log documents preserve historical evidence and do not override current behavior.
