'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * The endpoints the storefront JS calls besides Irios-Context: the tiles of the advertised products and the empty
 * slot of a Display placement, and the service worker of the push notifications (its behaviour is in
 * test/js/service-worker.test.mjs). None of them may answer anything when the integration (or that part of it) is not
 * configured.
 */

var SETTINGS = {
    configured: true,
    sponsoredEnabled: true,
    display: [{ tag: 'brands', id: 31, auth: 'b', format: 'image', type: 'banner', device: 'all', position: '' }],
    push: { id: 9, auth: 'p', trigger: 'after_pages', afterPages: 2, repeatDays: 30 }
};

function routes(settings) {
    var server = helpers.fakeServer();
    helpers.load('controllers/Irios', {
        server: server,
        '*/cartridge/scripts/irios/settings': { load: function () { return settings; } },
        '*/cartridge/scripts/irios/consent': { granted: function () { return false; } },
        '*/cartridge/scripts/irios/identity': { uids: function () { return []; } },
        '*/cartridge/scripts/irios/cookies': { value: function () { return null; } },
        '*/cartridge/scripts/irios/revocation': {},
        'dw/system/Site': { getCurrent: function () { return { getName: function () { return 'My "Shop"'; } }; } },
        '*/cartridge/scripts/irios/serviceWorker': helpers.load('scripts/irios/serviceWorker')
    });
    return server.routes;
}

function run(route, querystring) {
    var res = helpers.fakeResponse();
    var called = false;
    route({ querystring: querystring || {} }, res, function () { called = true; });
    expect(called).to.equal(true);
    return res;
}

describe('Irios-Cards', function () {
    it('renders the storefront tile of each advertised product', function () {
        var res = run(routes(SETTINGS).Cards, { ids: '47,5' });

        expect(res.template).to.equal('irios/cards');
        expect(res.model.productIds).to.deep.equal(['47', '5']);
    });

    it('more ids than one page of ads is not a storefront asking for its tiles', function () {
        var ids = [];
        for (var i = 0; i < 40; i += 1) {
            ids.push(String(i));
        }
        var res = run(routes(SETTINGS).Cards, { ids: ids.join(',') });

        expect(res.model.productIds).to.have.length(20);
    });

    it('without Sponsored Products, or without ids, it answers nothing', function () {
        expect(run(routes(SETTINGS).Cards, { ids: '' }).status).to.equal(404);
        var off = Object.assign({}, SETTINGS, { sponsoredEnabled: false });
        expect(run(routes(off).Cards, { ids: '47' }).status).to.equal(404);
    });
});

describe('Irios-Display', function () {
    it('an empty slot with the tag of the placement', function () {
        var res = run(routes(SETTINGS).Display, { tag: 'BRANDS' });

        expect(res.template).to.equal('irios/display');
        expect(res.model.iriosTag).to.equal('brands');
        expect(res.model.iriosPageType).to.equal('');
    });

    it('only a page type of the IRIOS catalog, never free text from the URL', function () {
        expect(run(routes(SETTINGS).Display, { tag: 'brands', pageType: 'MERCHANDISING' }).model.iriosPageType)
            .to.equal('MERCHANDISING');
        expect(run(routes(SETTINGS).Display, { tag: 'brands', pageType: '"><script>' }).model.iriosPageType)
            .to.equal('');
    });

    it('a tag that is not a configured placement shows nothing', function () {
        expect(run(routes(SETTINGS).Display, { tag: 'made-up' }).status).to.equal(404);
    });
});

describe('Irios-ServiceWorker', function () {
    it('serves the service worker as JavaScript, without any header (B2C Commerce rejects Service-Worker-Allowed)', function () {
        var res = run(routes(SETTINGS).ServiceWorker);

        expect(res.contentType).to.equal('application/javascript; charset=UTF-8');
        expect(res.headers).to.deep.equal({});
        expect(res.printed).to.contain('addEventListener("push"');
        expect(res.printed).to.contain('notificationclick');
        // It only shows what IRIOS sends and opens its link: it caches nothing and intercepts no request
        expect(res.printed).to.not.contain('addEventListener("fetch"');
    });

    it('the store name goes in as a string it cannot close', function () {
        expect(run(routes(SETTINGS).ServiceWorker).printed).to.contain('var TITLE = "My \\"Shop\\"";');
    });

    it('without push configured, or without the integration, there is no service worker', function () {
        expect(run(routes(Object.assign({}, SETTINGS, { push: null })).ServiceWorker).status).to.equal(404);
        expect(run(routes(Object.assign({}, SETTINGS, { configured: false })).ServiceWorker).status).to.equal(404);
    });
});
