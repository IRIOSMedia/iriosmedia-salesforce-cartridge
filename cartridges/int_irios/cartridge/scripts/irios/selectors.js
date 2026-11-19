'use strict';

/**
 * Where each thing is in this storefront's HTML: the results grid, a product tile, the sidebar, the product tabs, the
 * related products. The ads are placed by finding these, so a theme that renders something else needs them changed.
 *
 * The defaults are SFRA's. A storefront with its own theme overrides them in the site preference
 * `iriosSelectors` (a JSON object by name), without waiting for a version of the cartridge. The storefront JS keeps
 * the same defaults, so a page printed by an older version still works.
 */

var DEFAULTS = {
    // The grid of a category or of the search results.
    grid: '.product-grid, .search-result-items',
    // One product of that grid.
    item: '.product-grid > div, .product[data-pid], .grid-tile',
    // Sorting, result count and pagination: a placement goes after them, not between them.
    listingControls: '.search-nav, .grid-header, .refinement-bar + div .row:first-child',
    // The sidebar of a category page.
    sidebar: '.refinement-bar, .refinements, aside.sidebar',
    // The tabs or description of a product page.
    productTabs: '.product-detail .description-and-detail, .product-detail .tabs, .description-and-detail',
    // Related and recommended products of a product page.
    related: '.recommendations, .product-detail .einstein-carousel, .product-slider',
    // The live search suggestions panel.
    suggestions: '.suggestions',
    // One product suggestion inside that panel.
    suggestionItem: '.suggestions .item, .suggestions .product-suggestions .item'
};

/**
 * @param {Object|string|null} override - the `iriosSelectors` preference: a JSON object by name, or its text
 * @returns {Object} selectors by name, with the storefront's own where it has them
 */
function build(override) {
    var given = override;
    if (typeof given === 'string') {
        try {
            given = JSON.parse(given);
        } catch (e) {
            given = null;
        }
    }
    var out = {};
    Object.keys(DEFAULTS).forEach(function (name) {
        var value = given && typeof given[name] === 'string' ? given[name].trim() : '';
        out[name] = value || DEFAULTS[name];
    });
    return out;
}

module.exports = { build: build, DEFAULTS: DEFAULTS };
