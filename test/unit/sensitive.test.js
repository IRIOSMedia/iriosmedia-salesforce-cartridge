'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * Sensitive categories: what is marked, what is below it, and the products and orders that are in it. What cannot be
 * checked counts as sensitive; without any sensitive category nothing changes.
 */

var root = { ID: 'root', root: true };
var health = { ID: 'health', displayName: 'Health', parent: root };
var allergy = { ID: 'allergy', displayName: 'Allergy', parent: health };
var sticks = { ID: 'sticks', displayName: 'Sticks', parent: root };

function load(config, products) {
    return helpers.load('scripts/irios/sensitive', {
        '*/cartridge/scripts/irios/settings': {
            load: function () {
                if (config instanceof Error) {
                    throw config;
                }
                return config;
            }
        },
        'dw/catalog/ProductMgr': {
            getProduct: function (id) {
                if (id === 'broken') {
                    throw new Error('catalog unavailable');
                }
                return (products || {})[id] || null;
            }
        }
    });
}

var privacy = { sensitiveCategories: ['health'], sensitiveSearch: false };

describe('sensitive categories', function () {
    it('a marked category and every category below it are sensitive, the rest are not', function () {
        var sensitive = load(privacy);
        expect(sensitive.category(health)).to.equal(true);
        expect(sensitive.category(allergy)).to.equal(true);
        expect(sensitive.category(sticks)).to.equal(false);
        expect(sensitive.category(null)).to.equal(false);
    });

    it('a loop in the category tree does not hang the page', function () {
        var a = { ID: 'a' };
        var b = { ID: 'b', parent: a };
        a.parent = b;
        expect(load(privacy).category(a)).to.equal(false);
    });

    it('a product is sensitive through its primary category, its assignments, its categories or its master', function () {
        var sensitive = load(privacy);
        expect(sensitive.product({ primaryCategory: allergy })).to.equal(true);
        expect(sensitive.product({ categoryAssignments: { toArray: function () { return [{ category: sticks }, { category: allergy }]; } } }))
            .to.equal(true);
        expect(sensitive.product({ categories: [sticks, allergy] })).to.equal(true);
        expect(sensitive.product({ variant: true, masterProduct: { categories: [allergy] }, categories: [] })).to.equal(true);
        expect(sensitive.product({ variationGroup: true, masterProduct: { primaryCategory: sticks } })).to.equal(false);
        expect(sensitive.product({ categories: [sticks], categoryAssignments: [null] })).to.equal(false);
    });

    it('a product that is not in the catalog any more counts as sensitive', function () {
        expect(load(privacy).product(null)).to.equal(true);
    });

    it('the page of a master is sensitive when one of its variants is', function () {
        var sensitive = load(privacy);
        var master = { master: true, categories: [sticks], variants: [{ variant: true, categories: [allergy] }] };
        expect(sensitive.productPage(master)).to.equal(true);
        expect(sensitive.productPage({ master: true, categories: [sticks], variants: [{ variant: true, categories: [] }] })).to.equal(false);
        expect(sensitive.productPage({ categories: [sticks] })).to.equal(false);
        expect(sensitive.productPage(null)).to.equal(true);
    });

    it('without sensitive categories nothing is sensitive, not even what cannot be checked', function () {
        var sensitive = load({ sensitiveCategories: [] });
        expect(sensitive.category(health)).to.equal(false);
        expect(sensitive.product(null)).to.equal(false);
        expect(sensitive.productPage(null)).to.equal(false);
        expect(sensitive.order({ productLineItems: [{ product: null }] })).to.equal(false);
        var event = { id: 'cart-view', products: [{ id: 'gone' }] };
        expect(sensitive.withoutSensitive(event)).to.equal(event);
        expect(sensitive.lookup(null)).to.equal(null);
    });

    it('when the settings cannot be read, everything counts as sensitive', function () {
        var sensitive = load(new Error('no site'));
        expect(sensitive.category(sticks)).to.equal(true);
        expect(sensitive.product({ categories: [sticks] })).to.equal(true);
        expect(sensitive.search()).to.equal(true);
        expect(sensitive.withoutSensitive({ id: 'cart-view', products: [{ id: 'p1' }] })).to.equal(null);
    });

    it('searches are sensitive only with "Treat all searches as sensitive"', function () {
        expect(load(privacy).search()).to.equal(false);
        expect(load({ sensitiveCategories: [], sensitiveSearch: true }).search()).to.equal(true);
    });

    it('an event keeps only the products that may be sent, or is not sent at all', function () {
        var sensitive = load(privacy, {
            p1: { categories: [sticks] },
            p2: { categories: [allergy] }
        });
        var event = { id: 'cart-view', products: [{ id: 'p1', quantity: 1 }, { id: 'p2', quantity: 1 }, { id: 'gone' }, { id: 'broken' }, {}] };
        expect(sensitive.withoutSensitive(event)).to.deep.equal({ id: 'cart-view', products: [{ id: 'p1', quantity: 1 }] });
        expect(event.products).to.have.length(5); // the original is not changed
        expect(sensitive.withoutSensitive({ id: 'add-to-cart', products: [{ id: 'p2' }] })).to.equal(null);
        // Events without products are left to the page
        expect(sensitive.withoutSensitive({ id: 'search', value: 'x' })).to.deep.equal({ id: 'search', value: 'x' });
        expect(sensitive.withoutSensitive(null)).to.equal(null);
    });

    it('an order with a sensitive product (or one no longer in the catalog) is sensitive; option lines are not checked', function () {
        var sensitive = load(privacy);
        var line = function (product, option) { return { product: product, optionProductLineItem: !!option }; };
        expect(sensitive.order({ productLineItems: [line({ categories: [sticks] }), line({ categories: [allergy] })] })).to.equal(true);
        expect(sensitive.order({ productLineItems: [line({ categories: [sticks] }), line(null, true)] })).to.equal(false);
        expect(sensitive.order({ productLineItems: { toArray: function () { return [line(null)]; } } })).to.equal(true);
        expect(sensitive.order({ productLineItems: null })).to.equal(false);
    });

    it('an order line of a variant is checked with the categories of its master', function () {
        var master = { ID: 'm1', primaryCategory: allergy };
        expect(load(privacy).order({ productLineItems: [{ product: { variant: true, masterProduct: master } }] })).to.equal(true);
    });
});
