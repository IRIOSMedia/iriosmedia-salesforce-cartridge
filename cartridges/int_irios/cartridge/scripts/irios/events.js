'use strict';

/**
 * IRIOS Media shopper events built on the server (product lines, cart changes). Only works with the dw.* objects it
 * is given, so it can be tested with plain objects. The storefront JS sends them, and only with consent.
 */

function toArray(collection) {
    if (!collection) {
        return [];
    }
    if (Array.isArray(collection)) {
        return collection;
    }
    return typeof collection.toArray === 'function' ? collection.toArray() : [];
}

function money(value) {
    var number = value && typeof value === 'object' && 'value' in value ? Number(value.value) : Number(value);
    return isFinite(number) ? Math.round(number * 100) / 100 : null;
}

/**
 * Product line of an event: catalog id (the variant's when there is one), unit price as shown, quantity ≥ 1.
 * @param {string} id - product id
 * @param {*} price - number or dw.value.Money
 * @param {number} [quantity] - quantity
 * @returns {Object|null} {id, price, quantity}, null without an id
 */
function line(id, price, quantity) {
    if (!id) {
        return null;
    }
    var q = Math.max(1, Math.round(Number(quantity) || 1));
    var result = { id: String(id), quantity: q };
    var p = money(price);
    if (p !== null) {
        result.price = p;
    }
    return result;
}

/**
 * The product a product page stands for in its product-view: the product itself or, for a master (whose page shows
 * no variant until one is chosen), its default variant if online and in stock, otherwise the first one in stock,
 * otherwise the first one. The same rule as the IRIOS Media plugin for WooCommerce.
 * @param {dw.catalog.Product} product - product of the page
 * @returns {dw.catalog.Product|null} product to report
 */
function representative(product) {
    if (!product) {
        return null;
    }
    if (!product.master || !product.variationModel) {
        return product;
    }
    var model = product.variationModel;
    var variants = toArray(model.variants).filter(function (v) { return v && v.online !== false; });
    var inStock = function (v) { return !!(v.availabilityModel && v.availabilityModel.inStock); };
    var preferred = model.defaultVariant;
    if (preferred && preferred.online !== false && inStock(preferred)) {
        return preferred;
    }
    return variants.filter(inStock)[0] || variants[0] || product;
}

/**
 * product-view of a product page.
 * @param {dw.catalog.Product} product - product of the page
 * @returns {Object|null} event
 */
function productView(product) {
    var shown = representative(product);
    var price = shown && shown.priceModel ? shown.priceModel.price : null;
    var item = shown ? line(shown.ID, price, 1) : null;
    return item ? { id: 'product-view', products: [item] } : null;
}

/**
 * Event of a quantity change of a cart line: the difference as add-to-cart or remove-from-cart.
 * @param {Object} before - {id, price, quantity} before the change (quantity 0: not in the cart)
 * @param {number} after - quantity after the change (0: removed)
 * @returns {Object|null} event, null without a change
 */
function cartChange(before, after) {
    if (!before || !before.id) {
        return null;
    }
    var diff = Math.round(Number(after) || 0) - Math.round(Number(before.quantity) || 0);
    if (!diff) {
        return null;
    }
    return {
        id: diff > 0 ? 'add-to-cart' : 'remove-from-cart',
        products: [line(before.id, before.price, Math.abs(diff))]
    };
}

/**
 * A basket line as {id, price, quantity}: unit price before order discounts.
 * @param {dw.order.ProductLineItem} item - line
 * @returns {Object} line
 */
function basketLine(item) {
    var quantity = item.quantityValue !== undefined ? item.quantityValue : (item.quantity && item.quantity.value);
    var unit = item.basePrice || (item.price && quantity ? money(item.price) / quantity : null);
    return { id: String(item.productID), price: money(unit), quantity: Number(quantity) || 0 };
}

/**
 * cart-view of the cart page: every product line (not bonus or option lines).
 * @param {dw.order.Basket} basket - current basket
 * @returns {Object|null} event, null with an empty cart
 */
function cartView(basket) {
    var lines = toArray(basket && basket.productLineItems)
        .filter(function (item) { return item && !item.bonusProductLineItem && item.productID; })
        .map(function (item) {
            var l = basketLine(item);
            return line(l.id, l.price, l.quantity);
        })
        .filter(Boolean);
    return lines.length ? { id: 'cart-view', products: lines } : null;
}

/**
 * A line of the current basket by its uuid.
 * @param {dw.order.Basket} basket - current basket
 * @param {string} uuid - line uuid
 * @returns {Object|null} {id, price, quantity}
 */
function findLine(basket, uuid) {
    var item = toArray(basket && basket.productLineItems).filter(function (i) { return i && i.UUID === uuid; })[0];
    return item ? basketLine(item) : null;
}

module.exports = {
    line: line,
    representative: representative,
    productView: productView,
    cartChange: cartChange,
    cartView: cartView,
    findLine: findLine
};
