import { SHOPIFY_CONFIG } from "./config.js";
import { enhanceModalOptionSelectors } from "./modal-option-selectors.js";

let sdkPromise = null;
let client = null;
let uiPromise = null;
let uiInstance = null;
let modalReturnPosition = null;
let stopModalViewportTracking = null;
let activeSignatureCoordinator = null;
let materialSwitchInProgress = false;
const mountPromises = new WeakMap();
const signatureCoordinators = new Map();
const CART_RETURN_INTENT_KEY = "cbs.shopify.cart-return.v1";
const CART_RETURN_INTENT_MAX_AGE_MS = 4 * 60 * 60 * 1_000;
const SIGNATURE_MATERIALS = Object.freeze([
    Object.freeze({ label: "Signature Frame", productId: "8296598536261" }),
    Object.freeze({ label: "Signature Acrylic", productId: "8296938537029" }),
]);
const CART_LINE_QUANTITY_TEMPLATE = `
    <div class="{{data.classes.lineItem.controls}}" data-element="lineItem.controls">
        <div class="{{data.classes.lineItem.quantity}}" data-element="lineItem.quantity">
            <button class="{{data.classes.lineItem.quantityButton}} {{data.classes.lineItem.quantityDecrement}}" type="button" data-line-item-id="{{data.id}}" data-element="lineItem.quantityDecrement">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7h8v2H4z"/></svg>
                <span class="visuallyhidden">{{data.text.quantityDecrementAccessibilityLabel}}</span>
            </button>
            <input class="{{data.classes.lineItem.quantityInput}}" type="number" min="0" aria-label="{{data.text.quantityInputAccessibilityLabel}}" data-line-item-id="{{data.id}}" value="{{data.quantity}}" data-element="lineItem.quantityInput">
            <button class="{{data.classes.lineItem.quantityButton}} {{data.classes.lineItem.quantityIncrement}}" type="button" data-line-item-id="{{data.id}}" data-element="lineItem.quantityIncrement">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M12 7H9V4H7v3H4v2h3v3h2V9h3z"/></svg>
                <span class="visuallyhidden">{{data.text.quantityIncrementAccessibilityLabel}}</span>
            </button>
        </div>
        <button class="{{data.classes.lineItem.remove}}" type="button" data-line-item-id="{{data.id}}" data-element="lineItem.remove" aria-label="Remove {{data.title}} from cart">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path fill="currentColor" d="M5.5 2.5h5l.75 1.5H14v1.5H2V4h2.75l.75-1.5ZM4 6.5h8l-.55 7H4.55L4 6.5Zm2 1.25.3 4.25h1V7.75H6Zm2.7 0V12h1l.3-4.25H8.7Z"/>
            </svg>
            <span class="visuallyhidden">Remove {{data.title}} from cart</span>
        </button>
    </div>
`;

function removeCartLine(event, target) {
    event.preventDefault();
    event.stopPropagation();
    const button = target?.closest?.("[data-element='lineItem.remove']")
        ?? event.target?.closest?.("[data-element='lineItem.remove']");
    const lineItem = button?.closest?.(".shopify-buy__cart-item");
    const quantityInput = lineItem?.querySelector?.("[data-element='lineItem.quantityInput']");

    if (!button || !quantityInput || button.disabled) {
        return;
    }

    button.disabled = true;
    quantityInput.value = "0";
    const frameWindow = quantityInput.ownerDocument.defaultView;
    quantityInput.dispatchEvent(new frameWindow.Event("blur", { bubbles: true }));
}

function syncModalViewport() {
    const viewport = window.visualViewport;
    const width = Math.max(1, Math.round(viewport?.width ?? window.innerWidth));
    const height = Math.max(1, Math.round(viewport?.height ?? window.innerHeight));
    const offsetLeft = Math.max(0, Math.round(viewport?.offsetLeft ?? 0));
    const offsetTop = Math.max(0, Math.round(viewport?.offsetTop ?? 0));
    const rootStyle = document.documentElement.style;

    rootStyle.setProperty("--cbs-shopify-modal-viewport-width", `${width}px`);
    rootStyle.setProperty("--cbs-shopify-modal-viewport-height", `${height}px`);
    rootStyle.setProperty("--cbs-shopify-modal-viewport-left", `${offsetLeft}px`);
    rootStyle.setProperty("--cbs-shopify-modal-viewport-top", `${offsetTop}px`);
}

function beginModalViewportTracking() {
    stopModalViewportTracking?.();
    syncModalViewport();

    const viewport = window.visualViewport;
    const resizeTarget = viewport ?? window;
    resizeTarget.addEventListener("resize", syncModalViewport, { passive: true });
    viewport?.addEventListener("scroll", syncModalViewport, { passive: true });

    stopModalViewportTracking = () => {
        resizeTarget.removeEventListener("resize", syncModalViewport);
        viewport?.removeEventListener("scroll", syncModalViewport);
        stopModalViewportTracking = null;
    };
}

function clearModalViewport() {
    stopModalViewportTracking?.();
    const rootStyle = document.documentElement.style;

    rootStyle.removeProperty("--cbs-shopify-modal-viewport-width");
    rootStyle.removeProperty("--cbs-shopify-modal-viewport-height");
    rootStyle.removeProperty("--cbs-shopify-modal-viewport-left");
    rootStyle.removeProperty("--cbs-shopify-modal-viewport-top");
}

function captureModalReturnPosition() {
    if (!modalReturnPosition) {
        modalReturnPosition = Object.freeze({
            left: window.scrollX,
            top: window.scrollY,
        });
    }
    beginModalViewportTracking();
}

function scrollToSavedPosition(position) {
    if (!position) {
        return;
    }

    const restore = () => window.scrollTo({
        left: position.left,
        top: position.top,
        behavior: "auto",
    });

    restore();
    window.requestAnimationFrame(restore);
}

function formatModalTypography(documentRef) {
    documentRef.querySelectorAll(
        ".shopify-buy__product-description h1, .shopify-buy__product-description h2, .shopify-buy__product-description h3, .shopify-buy__product-description h4, .shopify-buy__product-description h5, .shopify-buy__product-description h6",
    ).forEach(titleNode => {
        titleNode.style.fontWeight = "400";
    });

    formatPriceDecimals(
        documentRef,
        "[data-element='product.price']",
        "cbs-modal-price__decimals",
    );
}

function formatPriceDecimals(documentRef, selector, decimalsClass) {
    documentRef.querySelectorAll(selector).forEach(priceNode => {
        if (priceNode.querySelector(`.${decimalsClass}`)) {
            return;
        }

        const priceText = priceNode.textContent.trim();
        const priceParts = priceText.match(/^(.*?)([.,]\d{2})(\s*[A-Z]{3})?$/);

        if (!priceParts) {
            return;
        }

        priceNode.style.display = "inline-block";
        priceNode.style.height = "16.8px";
        priceNode.style.lineHeight = "16.8px";

        const decimals = documentRef.createElement("span");
        decimals.className = decimalsClass;
        decimals.textContent = priceParts[2];
        decimals.style.fontSize = "0.64em";
        decimals.style.fontWeight = "400";
        decimals.style.letterSpacing = "0";
        decimals.style.position = "relative";
        decimals.style.top = "-0.32em";

        priceNode.replaceChildren(
            documentRef.createTextNode(priceParts[1]),
            decimals,
            documentRef.createTextNode(priceParts[3] ?? ""),
        );
    });
}

function formatCartTypography(documentRef) {
    formatPriceDecimals(
        documentRef,
        ".shopify-buy__cart-item__price, [data-element='cart.subtotal']",
        "cbs-cart-price__decimals",
    );
}

function enhanceModalTypography(attempt = 0) {
    const modalFrame = document.querySelector(".shopify-buy-frame--modal iframe");
    const modalDocument = modalFrame?.contentDocument;

    if (!modalDocument?.body) {
        if (attempt < 12) {
            window.requestAnimationFrame(() => enhanceModalTypography(attempt + 1));
        }
        return;
    }

    formatModalTypography(modalDocument);
    enhanceModalOptionSelectors(modalDocument);

    if (modalDocument.documentElement.dataset.cbsTypographyObserver === "true") {
        return;
    }

    modalDocument.documentElement.dataset.cbsTypographyObserver = "true";
    const observer = new modalDocument.defaultView.MutationObserver(() => {
        formatModalTypography(modalDocument);
        renderSignatureMaterialSelector();
    });
    observer.observe(modalDocument.body, {
        childList: true,
        characterData: true,
        subtree: true,
    });
}

function enhanceCartTypography(attempt = 0) {
    const cartFrame = document.querySelector(".shopify-buy-frame--cart iframe");
    const cartDocument = cartFrame?.contentDocument;

    if (!cartDocument?.body) {
        if (attempt < 12) {
            window.requestAnimationFrame(() => enhanceCartTypography(attempt + 1));
        }
        return;
    }

    formatCartTypography(cartDocument);

    if (cartDocument.documentElement.dataset.cbsTypographyObserver === "true") {
        return;
    }

    cartDocument.documentElement.dataset.cbsTypographyObserver = "true";
    const observer = new cartDocument.defaultView.MutationObserver(() => {
        formatCartTypography(cartDocument);
    });
    observer.observe(cartDocument.body, {
        childList: true,
        characterData: true,
        subtree: true,
    });
}

function maintainModalReturnPosition() {
    syncModalViewport();
    scrollToSavedPosition(modalReturnPosition);
    window.requestAnimationFrame(() => {
        enhanceModalTypography();
        renderSignatureMaterialSelector();
    });
}

function restoreModalReturnPosition() {
    if (materialSwitchInProgress) {
        return;
    }

    const returnPosition = modalReturnPosition;
    modalReturnPosition = null;

    window.requestAnimationFrame(() => {
        clearModalViewport();
        scrollToSavedPosition(returnPosition);
    });
}

function recordCartReturnIntent(storage = globalThis.sessionStorage, now = Date.now()) {
    try {
        storage?.setItem(CART_RETURN_INTENT_KEY, String(now));
    } catch {
        // Checkout must remain usable when session storage is unavailable.
    }
}

function consumeCartReturnIntent(
    storage = globalThis.sessionStorage,
    now = Date.now(),
) {
    try {
        const recordedAt = Number(storage?.getItem(CART_RETURN_INTENT_KEY));
        storage?.removeItem(CART_RETURN_INTENT_KEY);
        return Number.isFinite(recordedAt)
            && recordedAt > 0
            && now >= recordedAt
            && now - recordedAt <= CART_RETURN_INTENT_MAX_AGE_MS;
    } catch {
        return false;
    }
}

function isSdkReady() {
    return Boolean(window.ShopifyBuy?.buildClient && window.ShopifyBuy?.UI);
}

function loadShopifyBuySdk() {
    if (isSdkReady()) {
        return Promise.resolve(window.ShopifyBuy);
    }

    if (sdkPromise) {
        return sdkPromise;
    }

    sdkPromise = new Promise((resolve, reject) => {
        let script = document.getElementById(SHOPIFY_CONFIG.sdkScriptId);

        const handleLoad = () => {
            if (!isSdkReady()) {
                reject(new Error("Shopify Buy Button SDK loaded without its UI runtime."));
                return;
            }

            resolve(window.ShopifyBuy);
        };

        const handleError = () => reject(new Error("Unable to load the Shopify Buy Button SDK."));

        if (!script) {
            script = document.createElement("script");
            script.id = SHOPIFY_CONFIG.sdkScriptId;
            script.async = true;
            script.src = SHOPIFY_CONFIG.sdkUrl;
        }

        script.addEventListener("load", handleLoad, { once: true });
        script.addEventListener("error", handleError, { once: true });

        if (!script.isConnected) {
            document.head.appendChild(script);
        }

        if (isSdkReady()) {
            handleLoad();
        }
    });

    return sdkPromise;
}

export async function getShopifyUi() {
    if (!uiPromise) {
        uiPromise = loadShopifyBuySdk().then(ShopifyBuy => {
            if (!client) {
                client = ShopifyBuy.buildClient({
                    domain: SHOPIFY_CONFIG.domain,
                    storefrontAccessToken: SHOPIFY_CONFIG.storefrontAccessToken,
                });
            }

            return ShopifyBuy.UI.onReady(client);
        }).then(ui => {
            uiInstance = ui;
            return ui;
        });
    }

    return uiPromise;
}

function waitForExistingCart(ui, timeoutMs = 8_000, pollIntervalMs = 50) {
    const deadline = Date.now() + Math.max(0, timeoutMs);

    return new Promise(resolve => {
        const inspect = () => {
            const cart = ui?.components?.cart?.[0] ?? null;
            const lineItems = cart?.model?.lineItems;

            if ((Array.isArray(lineItems) && lineItems.length > 0) || Date.now() >= deadline) {
                resolve(cart);
                return;
            }

            window.setTimeout(inspect, pollIntervalMs);
        };

        inspect();
    });
}

export async function restoreShopifyCartAfterReturn({
    product,
    node,
    storage = globalThis.sessionStorage,
    now = Date.now(),
    mountProduct = mountShopifyProduct,
    loadUi = getShopifyUi,
    timeoutMs = 8_000,
    pollIntervalMs = 50,
} = {}) {
    if (!consumeCartReturnIntent(storage, now)) {
        return Object.freeze({ status: "ignored", lineItemCount: 0 });
    }

    if (!product || !node) {
        return Object.freeze({ status: "unavailable", lineItemCount: 0 });
    }

    try {
        await mountProduct(product, node);
        const ui = await loadUi();
        const cart = await waitForExistingCart(ui, timeoutMs, pollIntervalMs);
        const lineItems = cart?.model?.lineItems;

        if (!Array.isArray(lineItems) || lineItems.length === 0) {
            return Object.freeze({
                status: cart?.model ? "empty" : "unavailable",
                lineItemCount: 0,
            });
        }

        ui.openCart();
        return Object.freeze({ status: "opened", lineItemCount: lineItems.length });
    } catch {
        return Object.freeze({ status: "unavailable", lineItemCount: 0 });
    }
}

function getSignaturePresentation(product) {
    const presentation = product.group === "signature-art"
        ? product.presentation
        : null;

    return presentation?.variantId && presentation?.selectedOptions?.length
        ? presentation
        : null;
}

function getVariantOptionValue(variant, optionName) {
    const options = variant?.selectedOptions ?? variant?.optionValues ?? [];
    return options.find(option => option.name === optionName)?.value ?? null;
}

function optionValueIdentity(value) {
    return typeof value === "string" ? value : value?.value ?? value?.name ?? null;
}

function componentProductId(component) {
    return String(component?.model?.id ?? "").split("/").pop();
}

function componentVariantId(component) {
    return String(component?.selectedVariant?.id ?? "").split("/").pop();
}

function signatureCoordinatorFor(product, presentation) {
    if (!presentation?.artwork) {
        return null;
    }

    let coordinator = signatureCoordinators.get(presentation.artwork);

    if (!coordinator) {
        coordinator = {
            artwork: presentation.artwork,
            activeMaterial: SIGNATURE_MATERIALS[0].label,
            components: new Map(),
        };
        signatureCoordinators.set(presentation.artwork, coordinator);
    }

    const material = SIGNATURE_MATERIALS.find(candidate => candidate.productId === product.productId);
    return material ? { coordinator, material } : null;
}

function registerSignatureComponent(component, product, presentation) {
    const registration = signatureCoordinatorFor(product, presentation);

    if (!registration) {
        return;
    }

    registration.coordinator.components.set(registration.material.label, component);
}

function activateModalContext(component, product, presentation) {
    const registration = signatureCoordinatorFor(product, presentation);
    activeSignatureCoordinator = registration?.coordinator ?? null;

    if (registration) {
        registration.coordinator.activeMaterial = registration.material.label;
        registration.coordinator.activeComponent = component;
    }

    captureModalReturnPosition();
}

function applyComponentOptions(component, options) {
    ["Orientation", "Size"].forEach(optionName => {
        if (options[optionName]) {
            component.updateVariant(optionName, options[optionName]);
        }
    });

    return component.selectedVariant
        && component.selectedOptions?.Artwork === options.Artwork
        && component.selectedOptions?.Orientation === options.Orientation
        && component.selectedOptions?.Size === options.Size;
}

async function switchSignatureMaterial(materialLabel, select) {
    const coordinator = activeSignatureCoordinator;
    const currentComponent = coordinator?.activeComponent;
    const currentModalProduct = currentComponent?.modal?.product;
    const targetComponent = coordinator?.components.get(materialLabel);

    if (
        !coordinator
        || !currentModalProduct
        || !targetComponent
        || materialLabel === coordinator.activeMaterial
    ) {
        return;
    }

    const selectedOptions = Object.freeze({
        Artwork: coordinator.artwork,
        Orientation: currentModalProduct.selectedOptions?.Orientation,
        Size: currentModalProduct.selectedOptions?.Size,
    });
    const expectedProduct = SIGNATURE_MATERIALS.find(material => material.label === materialLabel);

    select.disabled = true;
    select.setAttribute("aria-busy", "true");

    if (
        !applyComponentOptions(targetComponent, selectedOptions)
        || componentProductId(targetComponent) !== expectedProduct?.productId
        || !componentVariantId(targetComponent)
    ) {
        select.value = coordinator.activeMaterial;
        select.disabled = false;
        select.removeAttribute("aria-busy");
        console.error(`CicloBeef material variant could not be resolved for ${coordinator.artwork}.`);
        return;
    }

    materialSwitchInProgress = true;
    await Promise.resolve(currentComponent.modal.close());
    await Promise.resolve(targetComponent.openModal());
    const targetModalProduct = targetComponent.modal?.product;

    if (
        !applyComponentOptions(targetModalProduct, selectedOptions)
        || componentProductId(targetModalProduct) !== expectedProduct.productId
        || !componentVariantId(targetModalProduct)
    ) {
        console.error(`CicloBeef material modal could not be resolved for ${coordinator.artwork}.`);
        await Promise.resolve(targetComponent.modal?.close());
        await Promise.resolve(currentComponent.openModal());
        applyComponentOptions(currentComponent.modal?.product, selectedOptions);
    }

    materialSwitchInProgress = false;
}

function renderSignatureMaterialSelector() {
    const coordinator = activeSignatureCoordinator;
    const modalFrame = document.querySelector(".shopify-buy-frame--modal iframe");
    const modalDocument = modalFrame?.contentDocument;
    const orientation = modalDocument?.querySelector('select[name="Orientation"]');

    if (!coordinator || !orientation || coordinator.components.size !== SIGNATURE_MATERIALS.length) {
        return;
    }

    const existing = modalDocument.querySelector('select[name="Material"]');

    if (existing) {
        existing.value = coordinator.activeMaterial;
        return;
    }

    const field = modalDocument.createElement("div");
    field.className = "shopify-buy__option-select cbs-signature-material";
    const label = modalDocument.createElement("label");
    label.className = "shopify-buy__option-select__label";
    label.textContent = "Material";
    const wrapper = modalDocument.createElement("div");
    wrapper.className = "shopify-buy__option-select-wrapper";
    const select = modalDocument.createElement("select");
    const selectId = `cbs-signature-material-${coordinator.artwork.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    select.id = selectId;
    select.name = "Material";
    select.className = "shopify-buy__option-select__select";
    label.htmlFor = selectId;

    SIGNATURE_MATERIALS.forEach(material => {
        const option = modalDocument.createElement("option");
        option.value = material.label;
        option.textContent = material.label;
        select.append(option);
    });

    select.value = coordinator.activeMaterial;
    select.addEventListener("change", () => {
        switchSignatureMaterial(select.value, select).catch(error => {
            materialSwitchInProgress = false;
            console.error("CicloBeef material switch failed.", error);
        });
    });
    wrapper.append(select);
    field.append(label, wrapper);
    orientation.closest(".shopify-buy__option-select")?.before(field);
}

export function scopeSignaturePresentation(component, presentation) {
    const selectedOptions = presentation?.selectedOptions ?? [];

    if (
        !selectedOptions.length
        || !Array.isArray(component?.model?.images)
        || !Array.isArray(component?.model?.variants)
    ) {
        return false;
    }

    const scopedVariants = component.model.variants.filter(variant => (
        selectedOptions.every(expected => getVariantOptionValue(variant, expected.name) === expected.value)
    ));
    const selectedVariantId = String(presentation.variantId);

    if (
        !scopedVariants.length
        || !scopedVariants.some(variant => String(variant.id).split("/").pop() === selectedVariantId)
    ) {
        console.error(`CicloBeef presentation variants could not be resolved for ${presentation.artwork}.`);
        return false;
    }

    const artworkImageOrientations = new Map();
    scopedVariants.forEach(variant => {
        const imageId = variant.image?.id;
        const orientation = getVariantOptionValue(variant, "Orientation");

        if (imageId && (orientation === "Horizontal" || orientation === "Vertical")) {
            artworkImageOrientations.set(imageId, orientation);
        }
    });

    const retainedOrientations = new Set();
    const artworkImages = component.model.images.filter(image => {
        const orientation = artworkImageOrientations.get(image.id);

        if (!orientation || retainedOrientations.has(orientation)) {
            return false;
        }

        retainedOrientations.add(orientation);
        return true;
    });

    if (
        artworkImages.length !== 2
        || !retainedOrientations.has("Horizontal")
        || !retainedOrientations.has("Vertical")
    ) {
        console.error(`CicloBeef artwork orientations could not be resolved for ${presentation.artwork}.`);
        return false;
    }

    const scopedOptionValues = selectedOptions.map(expected => {
        const option = component.model.options?.find(candidate => candidate.name === expected.name);
        const values = Array.isArray(option?.values)
            ? option.values.filter(value => optionValueIdentity(value) === expected.value)
            : [];

        return { option, values };
    });

    if (scopedOptionValues.some(({ option, values }) => !option || values.length !== 1)) {
        console.error(`CicloBeef presentation options could not be resolved for ${presentation.artwork}.`);
        return false;
    }

    component.model.variants.splice(0, component.model.variants.length, ...scopedVariants);
    component.model.images.splice(0, component.model.images.length, ...artworkImages);
    scopedOptionValues.forEach(({ option, values }) => {
        option.values.splice(0, option.values.length, ...values);
    });
    return true;
}

function componentOptions(product, signaturePresentation = null) {
    const supportsDesktopHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const usesDesktopNavigation = supportsDesktopHover && window.matchMedia("(min-width: 1025px)").matches;
    const usesCompactViewport = window.matchMedia("(max-width: 499px)").matches;
    const usesTabletViewport = window.matchMedia(
        "(min-width: 641px) and (max-width: 1180px), (min-width: 641px) and (max-width: 1366px) and (hover: none) and (pointer: coarse)",
    ).matches;
    const usesIPadProViewport = window.matchMedia(
        "(min-width: 1024px) and (max-width: 1366px) and (hover: none) and (pointer: coarse)",
    ).matches;
    const usesIPadMiniViewport = window.matchMedia(
        "(min-width: 760px) and (max-width: 780px) and (min-height: 960px) and (max-height: 1100px) and (hover: none) and (pointer: coarse), (min-width: 960px) and (max-width: 1100px) and (min-height: 740px) and (max-height: 790px) and (hover: none) and (pointer: coarse)",
    ).matches;
    const usesTouchStoreActions = window.matchMedia("(max-width: 640px)").matches || usesTabletViewport;
    const usesDesktopCommerceSurface = usesDesktopNavigation
        && window.matchMedia("(min-width: 1181px)").matches;
    const usesGraphiteCommerceSurface = usesCompactViewport
        || usesTabletViewport
        || usesDesktopCommerceSurface;
    const usesContainedModal = usesTabletViewport
        || (supportsDesktopHover && window.matchMedia("(min-width: 1181px)").matches);
    const usesDesktopModalSurface = usesDesktopCommerceSurface;
    const usesJoinedModalPurchaseControls = usesCompactViewport
        || usesTabletViewport
        || usesDesktopModalSurface;
    const usesGraphiteModalSurface = usesGraphiteCommerceSurface || usesDesktopModalSurface;
    const touchActionGraphite = "#4A4A4A";
    const desktopActionGraphite = "#686868";
    const productButtonHoverStyle = supportsDesktopHover
        ? { "background-color": "#FFC300", "color": "#1A1A1A" }
        : { "background-color": "#363636", "color": "#FFFFFF" };
    const touchCartToggleStyle = {
        "background-color": "rgba(28, 28, 28, 0.68)",
        "outline": "none",
        "box-shadow": "none",
    };
    const graphiteCommerceSurfaceStyle = usesGraphiteCommerceSurface ? {
        "background-color": "rgba(28, 28, 28, 0.68)",
        "color": "#FFFFFF",
        "backdrop-filter": "blur(14px)",
        "-webkit-backdrop-filter": "blur(14px)",
    } : {};
    const graphiteModalSurfaceStyle = usesGraphiteModalSurface ? {
        "background-color": "rgba(28, 28, 28, 0.68)",
        "color": "#FFFFFF",
        "backdrop-filter": "blur(14px)",
        "-webkit-backdrop-filter": "blur(14px)",
    } : {};
    const mustardTouchActionStyle = usesGraphiteCommerceSurface ? {
        "background-color": "#FFC300",
        "color": "#1A1A1A",
    } : {};
    const mustardTouchActionHoverStyle = {
        "background-color": "#D6A400",
        "color": "#1A1A1A",
    };
    const productButtonLayoutStyle = usesCompactViewport
        ? { "display": "block", "margin-left": "auto", "margin-right": "auto" }
        : usesTabletViewport
            ? {
                "display": "block",
                "font-size": usesIPadMiniViewport || usesIPadProViewport ? "16px" : "14px",
                "min-width": usesIPadMiniViewport || usesIPadProViewport ? "200px" : "160px",
                "min-height": usesIPadMiniViewport || usesIPadProViewport ? "54px" : "48px",
                "margin-left": "auto",
                "margin-right": "auto",
                "padding": usesIPadMiniViewport || usesIPadProViewport ? "15px 34px" : "13px 28px",
            }
            : {};
    const modalImageStyle = usesCompactViewport
        ? {
            "display": "block",
            "width": "76%",
            "height": "auto",
            "max-width": "76%",
            "max-height": "240px",
            "margin": "0 auto",
            "object-fit": "contain",
        }
        : { "max-height": "320px", "object-fit": "contain" };
    const modalCarouselStyle = usesCompactViewport
        ? { "min-height": "64px", "margin-top": "10px" }
        : {};
    const modalCarouselControlStyle = usesGraphiteModalSurface
        ? {
            ...(usesCompactViewport ? {
                "top": "50%",
                "width": "44px",
                "height": "44px",
                "padding": "0",
                "border": "0",
                "border-radius": "0",
                "background-color": "transparent",
                "box-shadow": "none",
                "font-size": "0",
                "line-height": "0",
                "opacity": "1",
            } : {}),
            ...(usesIPadProViewport ? {
                "width": "52px",
                "height": "52px",
                "padding": "12px",
                "font-size": "28px",
                "line-height": "1",
                "opacity": "1",
            } : {}),
            "color": "#FFFFFF",
            "filter": "invert(1)",
        }
        : {};
    const modalCloseStyle = {
        "display": "flex",
        "align-items": "center",
        "justify-content": "center",
        "box-sizing": "border-box",
        "border": usesGraphiteModalSurface
            ? "1px solid rgba(255, 255, 255, 0.22)"
            : "0",
        "border-radius": "50%",
        "outline": "none",
        "background-color": "#4A4A4A",
        "background-image": "linear-gradient(45deg, transparent 43%, #FFFFFF 43%, #FFFFFF 57%, transparent 57%), linear-gradient(-45deg, transparent 43%, #FFFFFF 43%, #FFFFFF 57%, transparent 57%)",
        "background-position": "center",
        "background-repeat": "no-repeat",
        "background-size": "10px 10px",
        "box-shadow": usesGraphiteModalSurface
            ? "0 6px 16px rgba(0, 0, 0, 0.38), inset 0 0 0 1px rgba(255, 255, 255, 0.04)"
            : "none",
        "color": "#FFFFFF",
        "font-size": "0",
        "font-weight": "400",
        "line-height": "0",
        "text-align": "center",
        ":hover": {
            "background-color": usesGraphiteModalSurface ? "#525252" : "#565656",
        },
        ":focus": {
            "outline": "none",
            "background-color": usesGraphiteModalSurface ? "#565656" : "#5A5A5A",
        },
    };

    return {
        product: {
            buttonDestination: "modal",
            events: {
                afterInit: component => {
                    if (scopeSignaturePresentation(component, signaturePresentation)) {
                        registerSignatureComponent(component, product, signaturePresentation);
                    }
                },
                openModal: component => activateModalContext(component, product, signaturePresentation),
            },
            contents: {
                img: false,
                title: false,
                price: false,
                options: false,
                quantity: false,
                button: true,
            },
            styles: {
                product: {
                    "margin": "0",
                    "max-width": "100%",
                    "text-align": "center",
                },
                button: {
                    "background-color": usesTouchStoreActions ? touchActionGraphite : desktopActionGraphite,
                    "border-radius": "999px",
                    "font-family": "Inter, sans-serif",
                    "font-size": "12px",
                    "font-weight": "700",
                    "letter-spacing": "0.02em",
                    "min-height": "38px",
                    "padding": "10px 18px",
                    ...productButtonLayoutStyle,
                    ...(supportsDesktopHover && window.matchMedia("(min-width: 769px)").matches ? {
                        "min-height": usesTabletViewport ? "46px" : "36px",
                        "min-width": usesTabletViewport ? "156px" : "0",
                        "padding": usesTabletViewport ? "12px 26px" : "9px 16px",
                    } : {}),
                    ":hover": productButtonHoverStyle,
                    ":focus": { "background-color": "#4a4a4a" },
                },
            },
            text: { button: "Buy now" },
        },
        modalProduct: {
            contents: {
                img: false,
                imgWithCarousel: true,
                title: true,
                price: true,
                description: true,
                options: true,
                quantity: false,
                button: false,
                buttonWithQuantity: true,
            },
            text: { button: "Add to cart" },
            styles: {
                product: {
                    "max-width": "100%",
                    "margin": "0",
                    "padding": usesCompactViewport
                        ? "calc(52px + env(safe-area-inset-top)) 14px calc(18px + env(safe-area-inset-bottom))"
                        : "calc(60px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom))",
                    "@media (min-width: 500px)": {
                        "padding": "clamp(36px, 4.5vw, 42px) clamp(18px, 3.5vw, 30px) clamp(18px, 3.5vw, 30px)",
                    },
                },
                img: modalImageStyle,
                imgWrapper: usesContainedModal ? { "height": "auto" } : {},
                carousel: modalCarouselStyle,
                carouselPrevious: {
                    ...modalCarouselControlStyle,
                    ...(usesCompactViewport ? {
                        "left": "4px",
                        "transform": "translateY(-50%) rotate(180deg) scale(1.12)",
                    } : {}),
                },
                carouselNext: {
                    ...modalCarouselControlStyle,
                    ...(usesCompactViewport ? {
                        "right": "4px",
                        "transform": "translateY(-50%) scale(1.12)",
                    } : {}),
                },
                title: {
                    "font-family": "Playfair Display, serif",
                    "font-size": usesCompactViewport ? "22px" : "26px",
                    "font-weight": "400",
                    "line-height": "1.2",
                    ...(usesGraphiteModalSurface
                        ? { "color": "#FFFFFF" }
                        : usesContainedModal ? { "color": "#242424" } : {}),
                },
                compareAt: {
                    "display": "none",
                },
                price: {
                    "color": usesGraphiteModalSurface ? "#FFFFFF" : "#242424",
                    "font-family": "Inter, sans-serif",
                    "font-size": usesCompactViewport ? "22px" : "26px",
                    "font-variant-numeric": "tabular-nums",
                    "font-weight": "600",
                    "letter-spacing": "-0.02em",
                    "line-height": "16.8px",
                },
                description: {
                    "max-height": "7.5em",
                    "padding-right": "6px",
                    "overflow-y": "auto",
                    "font-size": "13px",
                    "line-height": "1.5",
                    ...(usesGraphiteModalSurface
                        ? { "color": "rgba(255, 255, 255, 0.82)" }
                        : usesContainedModal ? { "color": "#363636" } : {}),
                },
                options: usesGraphiteModalSurface ? {
                    "color": "rgba(255, 255, 255, 0.88)",
                } : {},
                select: usesGraphiteModalSurface ? {
                    "background-color": "rgba(255, 255, 255, 0.96)",
                    "color": "#1A1A1A",
                } : {},
                buttonWithQuantity: usesJoinedModalPurchaseControls ? {
                    "display": "grid",
                    "grid-template-columns": "3.5rem minmax(8.5rem, 1fr)",
                    "align-items": "stretch",
                    "width": usesDesktopModalSurface
                        ? "min(100%, 15rem)"
                        : "min(100%, 14rem)",
                    "margin": "20px 0 0",
                } : {},
                quantity: usesJoinedModalPurchaseControls ? {
                    "display": "block",
                    "width": "100%",
                    "height": "42px",
                    "margin": "0",
                } : {},
                quantityInput: usesJoinedModalPurchaseControls ? {
                    "box-sizing": "border-box",
                    "display": "block",
                    "width": "100%",
                    "height": "42px",
                    "margin": "0",
                    "padding": "0 16px",
                    "border": "0",
                    "border-radius": "999px 0 0 999px",
                    "background-color": "#FFFFFF",
                    "color": "#1A1A1A",
                    "font-family": "Inter, sans-serif",
                    "font-size": "14px",
                    "text-align": "center",
                } : {},
                buttonWrapper: usesJoinedModalPurchaseControls ? {
                    "display": "block",
                    "width": "100%",
                    "height": "42px",
                    "margin": "0",
                } : {},
                button: {
                    ...(usesDesktopNavigation && !usesTabletViewport ? {
                        "background-color": usesGraphiteModalSurface ? "#FFC300" : "#363636",
                        "color": usesGraphiteModalSurface ? "#1A1A1A" : "#FFFFFF",
                        "font-size": "12px",
                        "letter-spacing": "0.02em",
                        "min-height": "38px",
                        "padding": "10px 18px",
                    } : {
                        "background-color": "#1a1a1a",
                        ...mustardTouchActionStyle,
                    }),
                    "box-sizing": "border-box",
                    ...(usesJoinedModalPurchaseControls ? {
                        "display": "block",
                        "width": "100%",
                        "height": "42px",
                        "min-height": "42px",
                        "padding": "0 16px",
                        "border-radius": "0 999px 999px 0",
                    } : {
                        "border-radius": "999px",
                    }),
                    "font-family": "Inter, sans-serif",
                    "font-weight": "700",
                    ":hover": usesDesktopNavigation && !usesTabletViewport
                        ? usesGraphiteModalSurface ? mustardTouchActionHoverStyle : productButtonHoverStyle
                        : usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : { "background-color": "#8a6500" },
                    ":focus": usesDesktopNavigation && !usesTabletViewport
                        ? usesGraphiteModalSurface ? mustardTouchActionHoverStyle : { "background-color": "#4a4a4a" }
                        : usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : { "background-color": "#8a6500" },
                },
            },
        },
        modal: {
            events: {
                afterRender: maintainModalReturnPosition,
                closeModal: restoreModalReturnPosition,
            },
            styles: {
                overlay: {
                    "display": "block",
                    "padding": "0",
                    "overflow-y": "auto",
                    "overscroll-behavior": "contain",
                    "-webkit-overflow-scrolling": "touch",
                    "background-color": "rgba(20, 20, 20, 0.72)",
                    "@media (min-width: 500px)": {
                        "display": "flex",
                        "align-items": "center",
                        "justify-content": "center",
                        "padding": "clamp(24px, 5vh, 48px) 16px",
                    },
                    ...(usesContainedModal ? {
                        "display": "flex",
                        "align-items": "center",
                        "justify-content": "center",
                        "padding": "24px 16px",
                        "background-color": "rgba(20, 20, 20, 0.38)",
                    } : {}),
                },
                modal: {
                    "width": "100%",
                    "max-width": "100%",
                    "height": "100%",
                    "min-height": "100%",
                    "max-height": "100%",
                    "position": "fixed",
                    "top": "0",
                    "bottom": "0",
                    "left": "0",
                    "right": "0",
                    "margin": "0",
                    "overflow-y": "auto",
                    "overscroll-behavior": "contain",
                    "border": "0",
                    "border-radius": "0",
                    "background-color": "#fffdf7",
                    "box-shadow": "0 26px 70px rgba(0, 0, 0, 0.28)",
                    "@media (min-width: 500px)": {
                        "width": "calc(100% - 32px)",
                        "max-width": usesDesktopModalSurface ? "940px" : "820px",
                        "height": "auto",
                        "min-height": "auto",
                        "max-height": "calc(100% - 48px)",
                        "position": "relative",
                        "top": "auto",
                        "bottom": "auto",
                        "left": "auto",
                        "right": "auto",
                        "margin": "auto",
                        "border": usesTouchStoreActions
                            ? "0"
                            : "1px solid rgba(54, 54, 54, 0.18)",
                        "border-radius": "12px",
                    },
                    // Buy Button emits base styles after media rules. Override the
                    // fullscreen base for the shared tablet and desktop panel.
                    ...(usesContainedModal ? {
                        "width": "calc(100% - 32px)",
                        "max-width": usesDesktopModalSurface ? "940px" : "820px",
                        "height": "auto",
                        "min-height": "0",
                        "max-height": "calc(100dvh - 48px)",
                        "position": "relative",
                        "top": "auto",
                        "bottom": "auto",
                        "left": "auto",
                        "right": "auto",
                        "margin": "auto",
                        "border": usesGraphiteModalSurface
                            ? "0"
                            : "1px solid rgba(255, 255, 255, 0.65)",
                        "border-radius": "12px",
                        "background-color": "rgba(255, 253, 247, 0.90)",
                        "color": "#363636",
                        "backdrop-filter": "blur(12px)",
                        "-webkit-backdrop-filter": "blur(12px)",
                    } : {}),
                    ...graphiteModalSurfaceStyle,
                },
                close: {
                    "position": "fixed",
                    "top": "calc(8px + env(safe-area-inset-top))",
                    "right": "calc(8px + env(safe-area-inset-right))",
                    "width": "36px",
                    "height": "36px",
                    "font-size": "36px",
                    "line-height": "40px",
                    "padding": "0",
                    "color": "#363636",
                    ...modalCloseStyle,
                    "@media (min-width: 500px)": {
                        "position": "absolute",
                        "top": "8px",
                        "right": "8px",
                    },
                    ...(usesContainedModal ? {
                        "position": "absolute",
                        "top": "8px",
                        "right": "8px",
                    } : {}),
                },
            },
        },
        cart: {
            popup: false,
            events: {
                openCheckout: () => recordCartReturnIntent(),
                ...(usesGraphiteCommerceSurface ? {
                    afterRender: enhanceCartTypography,
                } : {}),
            },
            DOMEvents: {
                "click .cbs-buy-cart__remove": removeCartLine,
            },
            text: {
                total: "Subtotal",
                button: "Checkout",
            },
            styles: {
                cart: {
                    ...graphiteCommerceSurfaceStyle,
                },
                header: usesGraphiteCommerceSurface ? {
                    "background-color": "transparent",
                    "color": "#FFFFFF",
                } : {},
                title: usesGraphiteCommerceSurface ? {
                    "color": "#FFFFFF",
                } : {},
                lineItems: usesGraphiteCommerceSurface ? {
                    "color": "rgba(255, 255, 255, 0.88)",
                } : {},
                footer: usesGraphiteCommerceSurface ? {
                    "background-color": "transparent",
                } : {},
                subtotalText: usesGraphiteCommerceSurface ? {
                    "color": "rgba(255, 255, 255, 0.82)",
                } : {},
                subtotal: usesGraphiteCommerceSurface ? {
                    "color": "#FFFFFF",
                    "font-family": "Inter, sans-serif",
                    "font-variant-numeric": "tabular-nums",
                    "font-weight": "600",
                    "letter-spacing": "-0.02em",
                } : {},
                notice: usesGraphiteCommerceSurface ? {
                    "color": "rgba(255, 255, 255, 0.72)",
                } : {},
                close: {
                    "position": "fixed",
                    "top": "calc(8px + env(safe-area-inset-top))",
                    "right": "calc(8px + env(safe-area-inset-right))",
                    "width": "36px",
                    "height": "36px",
                    "font-size": "36px",
                    "line-height": "40px",
                    "padding": "0",
                    "color": "#363636",
                    ...modalCloseStyle,
                    "@media (min-width: 500px)": {
                        "position": "absolute",
                        "top": "8px",
                        "right": "8px",
                    },
                    ...(usesContainedModal ? {
                        "position": "absolute",
                        "top": "8px",
                        "right": "8px",
                    } : {}),
                },
                button: {
                    ...(usesDesktopNavigation ? {
                        "background-color": usesGraphiteCommerceSurface ? "#FFC300" : "#1a1a1a",
                        "color": usesGraphiteCommerceSurface ? "#1A1A1A" : "#FFFFFF",
                    } : {
                        "background-color": "#363636",
                        "color": "#FFFFFF",
                        ...mustardTouchActionStyle,
                        "font-size": usesTabletViewport ? "14px" : "12px",
                        "letter-spacing": "0.02em",
                        "min-height": usesTabletViewport ? "48px" : "38px",
                        "padding": usesTabletViewport ? "13px 28px" : "10px 18px",
                    }),
                    "border-radius": "999px",
                    "font-family": "Inter, sans-serif",
                    "font-weight": "700",
                    ":hover": usesDesktopNavigation
                        ? usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : { "background-color": "#8a6500" }
                        : usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : productButtonHoverStyle,
                    ":focus": usesDesktopNavigation
                        ? usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : { "background-color": "#8a6500" }
                        : usesGraphiteCommerceSurface
                            ? mustardTouchActionHoverStyle
                            : { "background-color": "#4a4a4a" },
                },
            },
        },
        lineItem: {
            templates: {
                quantity: CART_LINE_QUANTITY_TEMPLATE,
            },
            classes: {
                controls: "cbs-buy-cart__line-controls",
                remove: "cbs-buy-cart__remove",
            },
            styles: {
                title: usesGraphiteCommerceSurface ? {
                    "color": "#FFFFFF",
                } : {},
                variantTitle: usesGraphiteCommerceSurface ? {
                    "color": "rgba(255, 255, 255, 0.78)",
                } : {},
                price: usesGraphiteCommerceSurface ? {
                    "color": "#FFFFFF",
                    "font-family": "Inter, sans-serif",
                    "font-variant-numeric": "tabular-nums",
                    "font-weight": "600",
                    "letter-spacing": "-0.02em",
                } : {},
                controls: {
                    "display": "flex",
                    "align-items": "center",
                    "gap": "8px",
                    "min-height": "32px",
                    "margin-left": "80px",
                },
                quantity: {
                    "flex": "0 0 auto",
                    "height": "30px",
                    "margin-left": "0",
                    "margin-right": "0",
                },
                quantityButton: usesGraphiteCommerceSurface ? {
                    "background-color": "rgba(255, 255, 255, 0.96)",
                    "border-color": "rgba(255, 255, 255, 0.72)",
                    "color": "#1A1A1A",
                } : {},
                quantityInput: usesGraphiteCommerceSurface ? {
                    "background-color": "rgba(255, 255, 255, 0.96)",
                    "border-color": "rgba(255, 255, 255, 0.72)",
                    "color": "#1A1A1A",
                } : {},
                remove: {
                    "display": "inline-flex",
                    "align-items": "center",
                    "justify-content": "center",
                    "flex": "0 0 32px",
                    "width": "32px",
                    "height": "32px",
                    "margin": "0",
                    "padding": "0",
                    "vertical-align": "middle",
                    "border": "0",
                    "border-radius": "50%",
                    "background-color": "transparent",
                    "color": usesGraphiteCommerceSurface ? "#FFFFFF" : "#4c4c4c",
                    "cursor": "pointer",
                    ":hover": {
                        "background-color": usesGraphiteCommerceSurface
                            ? "rgba(255, 255, 255, 0.10)"
                            : "rgba(54, 54, 54, 0.08)",
                        "color": usesGraphiteCommerceSurface ? "#FFFFFF" : "#1a1a1a",
                    },
                    ":focus": {
                        "outline": "2px solid #FFC300",
                        "outline-offset": "2px",
                    },
                    ":disabled": {
                        "opacity": "0.45",
                        "cursor": "wait",
                    },
                },
            },
        },
        toggle: {
            styles: {
                toggle: {
                    ...(usesDesktopNavigation ? {
                        "display": "inline-flex",
                        "flex-direction": "column",
                        "align-items": "center",
                        "justify-content": "center",
                        "padding": "4px 6px",
                        "border-radius": "0",
                        "background-color": "transparent",
                        "box-shadow": "none",
                        "color": "#FFFFFF",
                    } : {
                        ...touchCartToggleStyle,
                        "backdrop-filter": "blur(14px)",
                        "-webkit-backdrop-filter": "blur(14px)",
                        "border": "0",
                        ...(usesCompactViewport
                            ? {
                                "min-width": "44px",
                                "padding": "6px 8px",
                                "font-size": "13px",
                            }
                            : usesTabletViewport ? {
                                "min-width": "76px",
                                "min-height": "68px",
                                "padding": "16px 20px",
                                "font-size": "18px",
                            } : {}),
                    }),
                    ":hover": usesDesktopNavigation
                        ? { "background-color": "transparent", "color": "#FFC300" }
                        : touchCartToggleStyle,
                    ":focus": usesDesktopNavigation
                        ? { "background-color": "transparent", "color": "#FFC300" }
                        : touchCartToggleStyle,
                    ":active": usesDesktopNavigation
                        ? { "background-color": "transparent", "color": "#FFC300" }
                        : touchCartToggleStyle,
                },
                count: usesDesktopNavigation ? {
                    "margin-right": "0",
                    "margin-bottom": "1px",
                    "font-size": "12px",
                    "font-weight": "600",
                    "line-height": "1",
                } : usesCompactViewport ? {
                    "font-size": "13px",
                    "font-weight": "600",
                } : usesTabletViewport ? {
                    "font-size": "18px",
                    "font-weight": "700",
                } : {},
            },
        },
    };
}

export function mountShopifyProduct(product, node) {
    if (mountPromises.has(node)) {
        return mountPromises.get(node);
    }

    const mountPromise = (async () => {
        node.dataset.shopifyMountState = "loading";

        try {
            const ui = await getShopifyUi();
            const signaturePresentation = getSignaturePresentation(product);
            const result = ui.createComponent("product", {
                id: product.productId,
                ...(signaturePresentation ? { variantId: signaturePresentation.variantId } : {}),
                node,
                options: componentOptions(product, signaturePresentation),
            });

            await Promise.resolve(result);
            node.dataset.shopifyMountState = "mounted";
        } catch (error) {
            node.dataset.shopifyMountState = "error";
            node.textContent = "Shopping is temporarily unavailable.";
            console.error("CicloBeef Shopify product mount failed.", error);
        }
    })();

    mountPromises.set(node, mountPromise);
    return mountPromise;
}

export function getCommerceDiagnostics() {
    return Object.freeze({
        sdkScriptCount: document.querySelectorAll(`script[src="${SHOPIFY_CONFIG.sdkUrl}"]`).length,
        clientCount: client ? 1 : 0,
        uiCount: uiInstance ? 1 : 0,
        cartRuntimeCount: uiInstance?.components?.cart?.length ?? 0,
        productComponentCount: uiInstance?.components?.product?.length ?? 0,
        signatureCoordinatorCount: signatureCoordinators.size,
        signatureCoordinators: [...signatureCoordinators.values()].map(coordinator => Object.freeze({
            artwork: coordinator.artwork,
            activeMaterial: coordinator.activeMaterial,
            componentCount: coordinator.components.size,
            productId: componentProductId(coordinator.activeComponent),
            variantId: componentVariantId(coordinator.activeComponent?.modal?.product ?? coordinator.activeComponent),
            selectedOptions: Object.freeze({
                ...(coordinator.activeComponent?.modal?.product?.selectedOptions
                    ?? coordinator.activeComponent?.selectedOptions
                    ?? {}),
            }),
        })),
    });
}
