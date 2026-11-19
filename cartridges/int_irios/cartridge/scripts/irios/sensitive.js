'use strict';

/**
 * Sensitive categories: what a shopper looks at or buys in them may reveal their health, a special category of
 * personal data (GDPR art. 9), and ads may not be based on profiles built with it (DSA art. 26.3). The merchant marks
 * those categories in Business Manager (General → Privacy); every category below a marked one is sensitive too,
 * including the ones created later. A product is sensitive when any of its categories in the site catalog (its
 * assignments and its primary category, and its master's for a variant) is. With the setting "Treat all searches as
 * sensitive", search results and the search box are sensitive too. Then:
 *
 * - events of a sensitive page (page-view, category-view, search) are not sent, and the product events (product-view,
 *   cart) keep only the products that are not sensitive: with none left, nothing is sent (viewData.js);
 * - ads on a sensitive page are requested without identifiers, as without consent (storefront JS, page.sensitive);
 * - the feed the IRIOS Media sync service reads leaves out the orders with a sensitive product, so the purchase never
 *   reaches IRIOS Media (rest-apis/irios-feed).
 *
 * What cannot be checked (an error, a product that is not in the catalog any more) counts as sensitive. Without any
 * sensitive category nothing is checked and nothing changes.
 */

var settings = require('*/cartridge/scripts/irios/settings');

/** Depth limit when going up the category tree: a catalog is never this deep, a loop in bad data never ends. */
var MAX_DEPTH = 100;

function toArray(collection) {
    if (!collection) {
        return [];
    }
    if (Array.isArray(collection)) {
        return collection;
    }
    return typeof collection.toArray === 'function' ? collection.toArray() : [];
}

/**
 * The sensitive category IDs of a site as a lookup, or null when there are none.
 * @param {Object} config - validated settings (settings.load())
 * @returns {Object|null} {categoryId: true}
 */
function lookup(config) {
    var list = (config && config.sensitiveCategories) || [];
    if (!list.length) {
        return null;
    }
    var ids = {};
    list.forEach(function (id) { ids[String(id)] = true; });
    return ids;
}

/**
 * Whether a category, or any category above it, is marked.
 * @param {dw.catalog.Category} node - category
 * @param {Object} ids - lookup
 * @returns {boolean} sensitive
 */
function categoryMarked(node, ids) {
    var current = node;
    for (var depth = 0; current && depth < MAX_DEPTH; depth += 1) {
        if (ids[String(current.ID)] === true) {
            return true;
        }
        if (current.root) {
            return false;
        }
        current = current.parent;
    }
    return false;
}

/** The categories of a product in the site catalog: its primary category and every assignment. */
function categoriesOf(source) {
    var list = [];
    if (source.primaryCategory) {
        list.push(source.primaryCategory);
    }
    toArray(source.categoryAssignments).forEach(function (assignment) {
        if (assignment && assignment.category) {
            list.push(assignment.category);
        }
    });
    return list.concat(toArray(source.categories).filter(Boolean));
}

/**
 * Whether a product is in a sensitive category: its own categories and, for a variant (or a variation group), its
 * master's, which is where SFRA catalogs usually assign them. A product that does not exist counts as sensitive.
 * @param {dw.catalog.Product} candidate - product
 * @param {Object} ids - lookup
 * @returns {boolean} sensitive
 */
function productMarked(candidate, ids) {
    if (!candidate) {
        return true;
    }
    var sources = [candidate];
    if ((candidate.variant || candidate.variationGroup) && candidate.masterProduct) {
        sources.push(candidate.masterProduct);
    }
    return sources.some(function (source) {
        return categoriesOf(source).some(function (node) {
            return categoryMarked(node, ids);
        });
    });
}

/** Runs a check with the site's sensitive categories: false without any, true when the check fails. */
function check(fn) {
    try {
        var ids = lookup(settings.load());
        return ids ? fn(ids) === true : false;
    } catch (e) {
        return true;
    }
}

/**
 * @param {dw.catalog.Category} listing - category of a listing (null: it does not exist, and reveals nothing)
 * @returns {boolean} whether its page is sensitive
 */
function category(listing) {
    return check(function (ids) {
        return !!listing && categoryMarked(listing, ids);
    });
}

/**
 * @param {dw.catalog.Product} item - product
 * @returns {boolean} whether it is sensitive
 */
function product(item) {
    return check(function (ids) {
        return productMarked(item, ids);
    });
}

/**
 * Whether a product page is sensitive: its product is or, on the page of a master, any of its variants (the shopper
 * chooses them on that page, and each choice is a product-view).
 * @param {dw.catalog.Product} shown - product of the page
 * @returns {boolean} sensitive
 */
function productPage(shown) {
    return check(function (ids) {
        if (productMarked(shown, ids)) {
            return true;
        }
        // The master was just checked: of each variant, only its own categories (most have none)
        return !!(shown.master || shown.variationGroup) && toArray(shown.variants).some(function (variant) {
            return !!variant && categoriesOf(variant).some(function (node) {
                return categoryMarked(node, ids);
            });
        });
    });
}

/** @returns {boolean} whether search results and the search box are sensitive */
function search() {
    try {
        return settings.load().sensitiveSearch === true;
    } catch (e) {
        return true;
    }
}

/**
 * An event that carries products without the sensitive ones; other events are returned as they are.
 * @param {Object} event - {id, products} or {id, value}
 * @returns {Object|null} the event to send, null when none of its products may be sent
 */
function withoutSensitive(event) {
    if (!event || !Array.isArray(event.products)) {
        return event || null;
    }
    var ids;
    try {
        ids = lookup(settings.load());
    } catch (e) {
        return null;
    }
    if (!ids) {
        return event;
    }
    var ProductMgr = require('dw/catalog/ProductMgr');
    var kept = event.products.filter(function (line) {
        try {
            return !!(line && line.id) && !productMarked(ProductMgr.getProduct(line.id), ids);
        } catch (e) {
            return false;
        }
    });
    if (!kept.length) {
        return null;
    }
    var copy = {};
    Object.keys(event).forEach(function (key) { copy[key] = event[key]; });
    copy.products = kept;
    return copy;
}

/**
 * Whether an order has a sensitive product (it is then left out of the feed). Option lines are part of their
 * product's line and are not checked on their own.
 * @param {dw.order.Order} placed - order
 * @returns {boolean} sensitive
 */
function order(placed) {
    return check(function (ids) {
        return toArray(placed.productLineItems).some(function (item) {
            return !!item && !item.optionProductLineItem && productMarked(item.product, ids);
        });
    });
}

module.exports = {
    lookup: lookup,
    categoryMarked: categoryMarked,
    productMarked: productMarked,
    category: category,
    product: product,
    productPage: productPage,
    search: search,
    withoutSensitive: withoutSensitive,
    order: order
};
