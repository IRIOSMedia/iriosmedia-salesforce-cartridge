'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

var pageContext = helpers.load('scripts/irios/pageContext');

var events = helpers.load('scripts/irios/events');

/**
 * A storefront controller with the IRIOS Media modules it uses.
 * @param {string} name - controller
 * @param {boolean} configured - the integration is configured
 * @param {Object} [extra] - more stubs (dw.catalog, dw.order…)
 * @param {Object} [privacy] - {sensitiveCategories, sensitiveSearch}
 */
function controller(name, configured, extra, privacy) {
    var server = helpers.fakeServer();
    var settings = { load: function () { return Object.assign({ configured: configured }, privacy || {}); } };
    var sensitive = helpers.load('scripts/irios/sensitive', Object.assign({ '*/cartridge/scripts/irios/settings': settings },
        extra && extra['dw/catalog/ProductMgr'] ? { 'dw/catalog/ProductMgr': extra['dw/catalog/ProductMgr'] } : {}));
    var stubs = Object.assign({
        server: server,
        '*/cartridge/scripts/irios/pageContext': pageContext,
        '*/cartridge/scripts/irios/events': events,
        '*/cartridge/scripts/irios/sensitive': sensitive,
        '*/cartridge/scripts/irios/viewData': helpers.load('scripts/irios/viewData', {
            '*/cartridge/scripts/irios/settings': settings,
            '*/cartridge/scripts/irios/sensitive': sensitive
        })
    }, extra || {});
    helpers.load('controllers/' + name, stubs);
    return server.routes;
}

function run(route, querystring, viewData) {
    return runAll(route, querystring, viewData).irios;
}

function runAll(route, querystring, viewData, req) {
    var res = helpers.fakeResponse(viewData);
    var called = false;
    route(Object.assign({ querystring: querystring || {} }, req || {}), res, function () { called = true; });
    expect(called).to.equal(true);
    return res.getViewData();
}

var root = { ID: 'root', root: true };
var sticks = { ID: 'sticks', displayName: 'Sticks', parent: root };

describe('controllers', function () {
    it('Home-Show is HOMEPAGE', function () {
        expect(run(controller('Home', true).Show)).to.deep.equal({ pageType: 'HOMEPAGE' });
    });

    it('Search-Show: SEARCH with a search (even inside a category), CATEGORY with only a category', function () {
        var catalog = { 'dw/catalog/CatalogMgr': { getCategory: function (id) { return id === 'sticks' ? sticks : null; } } };
        var routes = controller('Search', true, catalog);
        expect(run(routes.Show, { q: 'bauer', cgid: 'sticks' })).to.deep.equal({ pageType: 'SEARCH', searchQuery: 'bauer' });
        expect(run(routes.Show, { cgid: 'sticks' })).to.deep.equal({ pageType: 'CATEGORY', category: ['Sticks'] });
        expect(run(routes.Show, { cgid: 'unknown' })).to.deep.equal({ pageType: '' });
    });

    it('Search-Show: MERCHANDISING for a promotion or refinements alone; with nothing to tell, no type', function () {
        var routes = controller('Search', true, { 'dw/catalog/CatalogMgr': { getCategory: function () { return null; } } });
        var promotion = runAll(routes.Show, { pmid: 'summer-sale' });
        expect(promotion.irios).to.deep.equal({ pageType: 'MERCHANDISING' });
        expect(promotion.iriosEvents).to.deep.equal([]);
        expect(run(routes.Show, { preferences: { brand: 'Bauer' } })).to.deep.equal({ pageType: 'MERCHANDISING' });
        expect(run(routes.Show, { srule: 'top-sellers' })).to.equal(undefined);
    });

    it('Product-Show: PRODUCT_DETAIL with its category; without one, no type', function () {
        var products = {
            p1: { onlineCategories: [sticks] },
            p2: { onlineCategories: [] }
        };
        var routes = controller('Product', true, { 'dw/catalog/ProductMgr': { getProduct: function (id) { return products[id]; } } });
        expect(run(routes.Show, {}, { product: { id: 'p1' } })).to.deep.equal({ pageType: 'PRODUCT_DETAIL', category: ['Sticks'] });
        expect(run(routes.Show, {}, { product: { id: 'p2' } })).to.deep.equal({ pageType: '' });
    });

    it('cart and checkout are CHECKOUT; order confirmation, CONFIRMATION', function () {
        var emptyCart = { 'dw/order/BasketMgr': { getCurrentBasket: function () { return null; } } };
        expect(run(controller('Cart', true, emptyCart).Show)).to.deep.equal({ pageType: 'CHECKOUT' });
        expect(run(controller('Checkout', true).Begin)).to.deep.equal({ pageType: 'CHECKOUT' });
        expect(run(controller('Order', true).Confirm)).to.deep.equal({ pageType: 'CONFIRMATION' });
    });

    it('without the integration configured nothing is added to the page', function () {
        expect(run(controller('Home', false).Show)).to.equal(undefined);
    });
});

describe('controllers: events', function () {
    var catalog = { 'dw/catalog/CatalogMgr': { getCategory: function () { return sticks; } } };

    it('category, search, product and checkout pages carry their events', function () {
        var search = controller('Search', true, catalog);
        expect(runAll(search.Show, { cgid: 'sticks' }).iriosEvents).to.deep.equal([{ id: 'category-view', value: 'Sticks' }]);
        expect(runAll(search.Show, { q: ' bauer ' }).iriosEvents).to.deep.equal([{ id: 'search', value: 'bauer' }]);
        var product = { ID: 'p1', onlineCategories: [sticks], priceModel: { price: { value: 79.99 } } };
        var routes = controller('Product', true, { 'dw/catalog/ProductMgr': { getProduct: function () { return product; } } });
        expect(runAll(routes.Show, {}, { product: { id: 'p1' } }).iriosEvents)
            .to.deep.equal([{ id: 'product-view', products: [{ id: 'p1', quantity: 1, price: 79.99 }] }]);
        expect(runAll(controller('Checkout', true).Begin).iriosEvents).to.deep.equal([{ id: 'checkout-step', value: 'checkout' }]);
    });

    function cartWith(lines) {
        return { 'dw/order/BasketMgr': { getCurrentBasket: function () { return { productLineItems: lines }; } } };
    }

    it('cart page: cart-view with its lines', function () {
        var routes = controller('Cart', true, cartWith([
            { UUID: 'u1', productID: 'v1', quantityValue: 2, basePrice: { value: 10 } },
            { UUID: 'u2', productID: 'bonus', quantityValue: 1, basePrice: { value: 0 }, bonusProductLineItem: true }
        ]));
        expect(runAll(routes.Show).iriosEvents).to.deep.equal([{ id: 'cart-view', products: [{ id: 'v1', quantity: 2, price: 10 }] }]);
    });

    it('add to cart: add-to-cart in the JSON answer; not when it failed', function () {
        var stubs = { 'dw/catalog/ProductMgr': { getProduct: function () { return { priceModel: { price: { value: 5 } } }; } } };
        var routes = controller('Cart', true, stubs);
        expect(runAll(routes.AddProduct, {}, {}, { form: { pid: 'v1', quantity: '3' } }).iriosEvents)
            .to.deep.equal([{ id: 'add-to-cart', products: [{ id: 'v1', quantity: 3, price: 5 }] }]);
        expect(runAll(routes.AddProduct, {}, { error: true }, { form: { pid: 'v1', quantity: '3' } }).iriosEvents).to.equal(undefined);
    });

    // Like SFRA: req is not extensible, and the same res goes through the prepended step, the base route (which
    // writes the cart into the JSON answer) and the appended step
    function cartRoute(routes, name, querystring, baseViewData) {
        var req = Object.preventExtensions({ querystring: querystring });
        var res = helpers.fakeResponse();
        routes['before:' + name](req, res, function () {});
        res.setViewData(baseViewData || { items: [] });
        routes[name](req, res, function () {});
        return res.getViewData();
    }

    it('quantity change and removal: the difference, read before the change', function () {
        var line = { UUID: 'u1', productID: 'v1', quantityValue: 3, basePrice: { value: 10 } };
        var routes = controller('Cart', true, cartWith([line]));
        var updated = cartRoute(routes, 'UpdateQuantity', { uuid: 'u1', quantity: '1' });
        expect(updated.iriosEvents).to.deep.equal([{ id: 'remove-from-cart', products: [{ id: 'v1', quantity: 2, price: 10 }] }]);
        expect(updated).to.not.have.property('iriosLineBefore');

        var removed = cartRoute(routes, 'RemoveProductLineItem', { uuid: 'u1' });
        expect(removed.iriosEvents).to.deep.equal([{ id: 'remove-from-cart', products: [{ id: 'v1', quantity: 3, price: 10 }] }]);
        expect(removed).to.not.have.property('iriosLineBefore');
    });

    it('a failed cart change: no event, and nothing of IRIOS Media left in the answer', function () {
        var line = { UUID: 'u1', productID: 'v1', quantityValue: 3, basePrice: { value: 10 } };
        var routes = controller('Cart', true, cartWith([line]));
        var failed = cartRoute(routes, 'UpdateQuantity', { uuid: 'u1', quantity: '1' }, { error: true, errorMessage: 'x' });
        expect(failed).to.deep.equal({ error: true, errorMessage: 'x' });
    });
});

describe('controllers: sensitive categories', function () {
    var health = { ID: 'health', displayName: 'Health', parent: root };
    var allergy = { ID: 'allergy', displayName: 'Allergy', parent: health };
    var categories = { sticks: sticks, health: health, allergy: allergy };
    var catalog = { 'dw/catalog/CatalogMgr': { getCategory: function (id) { return categories[id] || null; } } };
    var privacy = { sensitiveCategories: ['health'] };

    it('a listing of a sensitive category, or of one below it, is a sensitive page without events', function () {
        var routes = controller('Search', true, catalog, privacy);
        var data = runAll(routes.Show, { cgid: 'allergy' });
        expect(data.irios).to.deep.equal({ pageType: 'CATEGORY', category: ['Health', 'Allergy'], sensitive: true });
        expect(data.iriosEvents).to.deep.equal([]);
        expect(runAll(routes.Show, { cgid: 'sticks' }).iriosEvents).to.deep.equal([{ id: 'category-view', value: 'Sticks' }]);
    });

    it('searches: sensitive inside a sensitive category, or all of them when so configured', function () {
        var routes = controller('Search', true, catalog, privacy);
        expect(runAll(routes.Show, { q: 'pollen', cgid: 'health' })).to.deep.include({
            irios: { pageType: 'SEARCH', searchQuery: 'pollen', sensitive: true }, iriosEvents: []
        });
        expect(runAll(routes.Show, { q: 'pollen' }).iriosEvents).to.deep.equal([{ id: 'search', value: 'pollen' }]);
        var all = controller('Search', true, catalog, { sensitiveSearch: true });
        expect(runAll(all.Show, { q: 'pollen' })).to.deep.include({
            irios: { pageType: 'SEARCH', searchQuery: 'pollen', sensitive: true }, iriosEvents: []
        });
    });

    it('the page of a sensitive product is sensitive and has no product-view; a variant counts its master\'s categories', function () {
        var master = { ID: 'm1', master: true, primaryCategory: allergy, variants: [] };
        var variant = { ID: 'v1', variant: true, masterProduct: master, priceModel: { price: { value: 9 } } };
        var products = { v1: variant, p2: { ID: 'p2', onlineCategories: [sticks], categories: [sticks] } };
        var routes = controller('Product', true, { 'dw/catalog/ProductMgr': { getProduct: function (id) { return products[id]; } } }, privacy);
        var data = runAll(routes.Show, {}, { product: { id: 'v1' } });
        expect(data.irios).to.deep.equal({ pageType: 'PRODUCT_DETAIL', category: ['Health', 'Allergy'], sensitive: true });
        expect(data.iriosEvents).to.deep.equal([]);
        expect(runAll(routes.Show, {}, { product: { id: 'p2' } }).irios).to.deep.equal({ pageType: 'PRODUCT_DETAIL', category: ['Sticks'] });
    });

    it('cart events keep only the products that are not sensitive, and none is sent when nothing is left', function () {
        var products = {
            p1: { ID: 'p1', categories: [sticks], priceModel: { price: { value: 5 } } },
            p2: { ID: 'p2', categoryAssignments: [{ category: allergy }], priceModel: { price: { value: 7 } } }
        };
        var stubs = {
            'dw/catalog/ProductMgr': { getProduct: function (id) { return products[id] || null; } },
            'dw/order/BasketMgr': {
                getCurrentBasket: function () {
                    return { productLineItems: [
                        { UUID: 'u1', productID: 'p1', quantityValue: 1, basePrice: { value: 5 } },
                        { UUID: 'u2', productID: 'p2', quantityValue: 1, basePrice: { value: 7 } },
                        { UUID: 'u3', productID: 'gone', quantityValue: 1, basePrice: { value: 3 } }
                    ] };
                }
            }
        };
        var routes = controller('Cart', true, stubs, privacy);
        var page = runAll(routes.Show);
        expect(page.irios).to.deep.equal({ pageType: 'CHECKOUT' });
        expect(page.iriosEvents).to.deep.equal([{ id: 'cart-view', products: [{ id: 'p1', quantity: 1, price: 5 }] }]);
        expect(runAll(routes.AddProduct, {}, {}, { form: { pid: 'p2', quantity: '1' } }).iriosEvents).to.equal(undefined);
        expect(runAll(routes.AddProduct, {}, {}, { form: { pid: 'p1', quantity: '1' } }).iriosEvents)
            .to.deep.equal([{ id: 'add-to-cart', products: [{ id: 'p1', quantity: 1, price: 5 }] }]);
        // Checkout steps carry no products: they are sent
        expect(runAll(controller('Checkout', true, {}, privacy).Begin).iriosEvents).to.deep.equal([{ id: 'checkout-step', value: 'checkout' }]);
    });

    it('cart and checkout are never sensitive pages, even when every product in the basket is', function () {
        var products = { p2: { ID: 'p2', categoryAssignments: [{ category: allergy }], priceModel: { price: { value: 7 } } } };
        var stubs = {
            'dw/catalog/ProductMgr': { getProduct: function (id) { return products[id] || null; } },
            'dw/order/BasketMgr': {
                getCurrentBasket: function () {
                    return { productLineItems: [{ UUID: 'u2', productID: 'p2', quantityValue: 1, basePrice: { value: 7 } }] };
                }
            }
        };
        var cart = runAll(controller('Cart', true, stubs, privacy).Show);
        expect(cart.irios).to.deep.equal({ pageType: 'CHECKOUT' });
        // Nothing left once the sensitive product is out: no cart-view
        expect(cart.iriosEvents).to.deep.equal([]);
        var checkout = runAll(controller('Checkout', true, stubs, privacy).Begin);
        expect(checkout.irios).to.deep.equal({ pageType: 'CHECKOUT' });
        expect(checkout.iriosEvents).to.deep.equal([{ id: 'checkout-step', value: 'checkout' }]);
    });
});

describe('controllers: order', function () {
    var notices;

    var revoked;

    function placeOrder(options) {
        var order = { custom: {}, customer: options.profile ? { profile: options.profile } : null };
        notices = [];
        revoked = [];
        var server = helpers.fakeServer();
        helpers.load('controllers/CheckoutServices', {
            server: server,
            '*/cartridge/scripts/irios/settings': { load: function () { return { configured: true, consentMode: 'external' }; } },
            '*/cartridge/scripts/irios/consent': helpers.load('scripts/irios/consent', {
                '*/cartridge/scripts/irios/cookies': helpers.load('scripts/irios/cookies')
            }),
            '*/cartridge/scripts/irios/cookies': helpers.load('scripts/irios/cookies'),
            '*/cartridge/scripts/irios/identity': helpers.load('scripts/irios/identity'),
            '*/cartridge/scripts/irios/stockNotice': { send: function (config, o) { notices.push(o); return true; } },
            '*/cartridge/scripts/irios/revocation': {
                revoke: function (browserId, profile) {
                    revoked.push({ browserId: browserId, customerNo: profile.customerNo, before: profile.custom.iriosConsent });
                    profile.custom.iriosConsent = false;
                    return { browser: false, customer: true };
                }
            },
            'dw/order/OrderMgr': { getOrder: function () { return order; } },
            'dw/system/Transaction': { wrap: function (fn) { fn(); } },
            'dw/system/Logger': { getLogger: function () { return { error: function () {} }; } }
        });
        // The cookies are in the B2C Commerce request, not in SFRA's req
        var cookies = { irs1P: options.cookie };
        if (options.consent !== undefined) {
            cookies.irios_consent = options.consent ? '1' : '0';
        }
        helpers.requestCookies(cookies);
        var res = helpers.fakeResponse(options.viewData || { orderID: '0001', orderToken: 't' });
        server.routes.PlaceOrder({}, res, function () {});
        return order.custom;
    }

    it('with consent keeps the IRIOS browser id on the order', function () {
        expect(placeOrder({ consent: true, cookie: 'fc:0F8FAD5B-D9CB-469F-A165-70867728950E' }))
            .to.deep.equal({ iriosConsent: true, iriosUid: '0f8fad5b-d9cb-469f-a165-70867728950e' });
    });

    it('without consent, or with a tampered cookie, no uid', function () {
        expect(placeOrder({ consent: false, cookie: 'fc:0f8fad5b-d9cb-469f-a165-70867728950e' })).to.deep.equal({ iriosConsent: false });
        expect(placeOrder({ consent: true, cookie: 'fc:<script>' })).to.deep.equal({ iriosConsent: true });
    });

    it('a registered customer who had said yes and buys without consent withdraws it, with no browser id', function () {
        var customer = { customerNo: '00123', custom: { iriosConsent: true } };
        expect(placeOrder({ consent: false, cookie: 'fc:0f8fad5b-d9cb-469f-a165-70867728950e', profile: customer }))
            .to.deep.equal({ iriosConsent: false });
        expect(revoked).to.deep.equal([{ browserId: null, customerNo: '00123', before: true }]);
        expect(customer.custom.iriosConsent).to.equal(false);
    });

    it('otherwise the order is only the customer\'s latest answer', function () {
        var customer = { customerNo: '00123', custom: { iriosConsent: false } };
        placeOrder({ consent: false, cookie: null, profile: customer });
        expect(customer.custom.iriosConsent).to.equal(false);
        var newcomer = { customerNo: '00124', custom: {} };
        placeOrder({ consent: false, cookie: null, profile: newcomer });
        expect(newcomer.custom.iriosConsent).to.equal(false);
        placeOrder({ consent: true, cookie: null, profile: customer });
        expect(customer.custom.iriosConsent).to.equal(true);
        expect(revoked).to.deep.equal([]);
    });

    it('a failed order is not touched', function () {
        expect(placeOrder({ consent: true, cookie: 'fc:x', viewData: { error: true } })).to.deep.equal({});
        expect(notices).to.have.length(0);
    });

    it('tells the sync service about the stock the order took, with or without consent', function () {
        placeOrder({ consent: true, cookie: 'fc:0f8fad5b-d9cb-469f-a165-70867728950e' });
        expect(notices).to.have.length(1);
        placeOrder({ consent: false, cookie: 'fc:0f8fad5b-d9cb-469f-a165-70867728950e' });
        expect(notices).to.have.length(1); // stock is catalog data, not the shopper's
    });
});
