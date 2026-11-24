'use strict';

/**
 * IRIOS Media page context (`pageType` of every ad request except push, and what that type requires): set by the
 * controllers in res.viewData.irios and read by the storefront JS. Only works with the dw.catalog objects it is given,
 * so it can be tested with plain objects.
 *
 * Page types without what they require are not changed into another type: no ads are requested on that page
 * (pageType ''). CATEGORY and PRODUCT_DETAIL require the category path, SEARCH the search.
 */

var NEEDS_CATEGORY = ['CATEGORY', 'PRODUCT_DETAIL'];
var NEEDS_SEARCH = ['SEARCH', 'SEARCH_BAR'];
var PAGE_TYPES = ['HOMEPAGE', 'SEARCH', 'SEARCH_BAR', 'CATEGORY', 'PRODUCT_DETAIL', 'MERCHANDISING', 'CHECKOUT',
    'CONFIRMATION', 'AI_ASSISTANT', 'PROMOTIONS'];
/** Types a Display placement may set on pages the cartridge does not classify (Page Designer, content pages) */
var DISPLAY_PAGE_TYPES = ['HOMEPAGE', 'MERCHANDISING', 'CHECKOUT', 'CONFIRMATION', 'AI_ASSISTANT', 'PROMOTIONS'];

/**
 * Names from the top-level category to this one (the catalog root, which shoppers never see, is left out).
 * @param {dw.catalog.Category} category - category
 * @returns {string[]} path of display names
 */
function categoryPath(category) {
    var path = [];
    var current = category;
    while (current && !current.root) {
        var name = current.displayName || current.ID;
        if (name) {
            path.unshift(String(name));
        }
        current = current.parent;
    }
    return path;
}

function depth(category) {
    var d = 0;
    var current = category;
    while (current && !current.root) {
        d++;
        current = current.parent;
    }
    return d;
}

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
 * Category path of a product: its primary category, or else the deepest of its categories (on a tie, the lowest ID),
 * the same rule as the catalog sent to IRIOS Media. Variants have no category assignments: their master's are used.
 * @param {dw.catalog.Product} product - product
 * @returns {string[]} path of display names, [] when it has no category
 */
function productCategoryPath(product) {
    if (!product) {
        return [];
    }
    var source = product.variant && product.masterProduct ? product.masterProduct : product;
    if (source.primaryCategory) {
        return categoryPath(source.primaryCategory);
    }
    var best = null;
    toArray(source.onlineCategories || source.categories).forEach(function (category) {
        if (!category || category.root) {
            return;
        }
        if (!best || depth(category) > depth(best) || (depth(category) === depth(best) && String(category.ID) < String(best.ID))) {
            best = category;
        }
    });
    return best ? categoryPath(best) : [];
}

/**
 * Context of a page of a given type, with what that type requires; pageType '' when it is missing. A sensitive page
 * (sensitive.js) is marked `sensitive: true` whatever its type: its events are not sent and its ads are requested
 * without identifiers. That is catalog data, the same for every visitor, so it may be in a cached page.
 * @param {string} pageType - IRIOS page type
 * @param {Object} [extra] - {category: string[], searchQuery: string, sensitive: boolean}
 * @returns {Object} {pageType, category?, searchQuery?, sensitive?}
 */
function context(pageType, extra) {
    var data = extra || {};
    var result = { pageType: '' };
    if (NEEDS_CATEGORY.indexOf(pageType) !== -1) {
        var category = (data.category || []).map(function (c) { return String(c).trim(); }).filter(Boolean);
        result = category.length ? { pageType: pageType, category: category } : result;
    } else if (NEEDS_SEARCH.indexOf(pageType) !== -1) {
        var searchQuery = String(data.searchQuery || '').trim().slice(0, 255);
        result = searchQuery ? { pageType: pageType, searchQuery: searchQuery } : result;
    } else if (PAGE_TYPES.indexOf(pageType) !== -1) {
        result = { pageType: pageType };
    }
    if (data.sensitive === true) {
        result.sensitive = true;
    }
    return result;
}

/** Whether a value of the query string is there and not blank. */
function given(value) {
    return value !== null && value !== undefined && String(value).trim() !== '';
}

/**
 * Whether an SFRA listing without a search (`q`) or a category (`cgid`) is still a listing the merchant set up: a
 * promotion (`pmid`), a price range (`pmin`, `pmax`) or attribute refinements such as a brand (`prefn1`/`prefv1`,
 * which SFRA's query string also reads into `preferences`). Such a page is MERCHANDISING; a listing with none of
 * them has nothing to tell the auction, and gets no type.
 *
 * @param {Object} querystring - req.querystring of Search-Show
 * @returns {boolean} the listing is a merchandising page
 */
function merchandising(querystring) {
    var qs = querystring || {};
    if (given(qs.q) || given(qs.cgid)) {
        return false;
    }
    if (given(qs.pmid) || given(qs.pmin) || given(qs.pmax)) {
        return true;
    }
    var preferences = qs.preferences && typeof qs.preferences === 'object' ? qs.preferences : {};
    var refined = Object.keys(preferences).some(function (name) { return given(preferences[name]); });
    return refined || Object.keys(qs).some(function (name) {
        return /^prefv\d+$/.test(name) && given(qs[name]) && given(qs['prefn' + name.slice(5)]);
    });
}

module.exports = {
    PAGE_TYPES: PAGE_TYPES,
    DISPLAY_PAGE_TYPES: DISPLAY_PAGE_TYPES,
    categoryPath: categoryPath,
    productCategoryPath: productCategoryPath,
    context: context,
    merchandising: merchandising
};
