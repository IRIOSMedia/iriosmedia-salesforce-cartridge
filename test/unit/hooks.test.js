'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * The template hooks are what puts IRIOS Media in every page: the anti-flicker of the search results and, at the end,
 * the configuration and the storefront JS. Without the integration configured they must print nothing at all.
 */

var SETTINGS = {
    configured: true,
    jsDomain: 'shop.irios.test',
    storeId: 42,
    consentMode: 'sfra',
    sponsoredEnabled: true,
    sponsoredUnits: [{ adUnit: 7, auth: 'a', positions: [1] }],
    sponsoredLabel: 'Advertisement',
    keepSingleResult: true,
    displayEnabled: false,
    display: [],
    displayInGridAfter: 6,
    push: { id: 9, auth: 'p', trigger: 'after_pages', afterPages: 2, repeatDays: 30 },
    selectorsRaw: ''
};

var ALIASES = { 'Irios-ServiceWorker': 'irios-sw' };

/**
 * Mounts the hooks and records what they render and log. `prefix` is what URLUtils puts before a route: '/' as with
 * a pipeline alias for every route, or the pipeline URL of a site without them.
 */
function hooks(settings, prefix, locales) {
    var locale = locales || { request: 'es_ES', site: 'es_ES' };
    var rendered = [];
    var warnings = [];
    var base = prefix || '/';
    var module = helpers.load('scripts/hooks/irios', {
        'dw/system/Logger': {
            getLogger: function () {
                return { warn: function (message, arg) { warnings.push(message.replace('{0}', arg)); } };
            }
        },
        'dw/template/ISML': {
            renderTemplate: function (template, model) { rendered.push({ template: template, model: model }); }
        },
        'dw/web/URLUtils': {
            url: function (route, name, value) {
                // The pipeline alias of the service worker, on a storefront with SEO URLs (B2C adds the locale to it)
                var path = base.indexOf('/on/') === 0 ? route : ALIASES[route] || route;
                var query = value ? '?' + name + '=' + value : '';
                if (ALIASES[route]) {
                    query = '?lang=es_ES';
                }
                return { toString: function () { return base + path + query; } };
            },
            staticURL: function (path) { return { toString: function () { return '/static' + path; } }; }
        },
        'dw/system/Site': { getCurrent: function () { return { getDefaultLocale: function () { return locale.site; } }; } },
        '*/cartridge/scripts/irios/settings': { load: function () { return settings; } },
        '*/cartridge/scripts/irios/storefrontConfig': helpers.load('scripts/irios/storefrontConfig'),
        '*/cartridge/scripts/irios/selectors': helpers.load('scripts/irios/selectors'),
        '*/cartridge/scripts/irios/adInfo': { build: function (url) { return { title: 'About this ad', privacyUrl: url }; } }
    });
    global.request = { locale: locale.request };
    return { module: module, rendered: rendered, warnings: warnings };
}

/** What the <head> hook rendered with a given template, or undefined. */
function inHead(page, template) {
    return page.rendered.filter(function (r) { return r.template === template; })[0];
}

describe('template hooks', function () {
    it('every page preconnects to the IRIOS script domain and asks for the context from the <head>', function () {
        var page = hooks(SETTINGS);
        page.module.htmlHead({ irios: { pageType: 'CATEGORY', category: ['Bags'] } });

        expect(page.rendered[0]).to.deep.equal({
            template: 'irios/head',
            model: { iriosOrigin: 'https://shop.irios.test', iriosContextUrl: '/Irios-Context' }
        });
    });

    it('the search results wait for the ads, and only there', function () {
        var search = hooks(SETTINGS);
        search.module.htmlHead({ irios: { pageType: 'SEARCH', searchQuery: 'bag' } });
        expect(inHead(search, 'irios/antiFlicker').model.iriosGrid).to.contain('.product-grid');

        var category = hooks(SETTINGS);
        category.module.htmlHead({ irios: { pageType: 'CATEGORY', category: ['Bags'] } });
        expect(inHead(category, 'irios/antiFlicker')).to.equal(undefined);
    });

    it('a selector from Business Manager cannot close the <style> it goes into', function () {
        var bad = Object.assign({}, SETTINGS, { selectorsRaw: '{"grid": ".x</style><script>alert(1)</script>"}' });
        var page = hooks(bad);

        page.module.htmlHead({ irios: { pageType: 'SEARCH' } });

        expect(inHead(page, 'irios/antiFlicker').model.iriosGrid).to.equal('.x/stylescriptalert(1)/script');
    });

    it('the fallback of the template reveals the results at the same 1.5 s as the storefront JS', function () {
        var fs = require('fs');
        var path = require('path');
        var template = fs.readFileSync(helpers.cartridgePath('templates/default/irios/antiFlicker.isml'), 'utf8');
        var js = fs.readFileSync(path.join(helpers.cartridgePath('static/default/js'), 'irios-ads.js'), 'utf8');

        var fallback = Number(/setTimeout\([\s\S]*?,\s*(\d+)\)/.exec(template)[1]);
        var reveal = Number(/REVEAL_MS\s*=\s*(\d+)/.exec(js)[1]);
        expect(fallback).to.equal(1500);
        expect(fallback).to.equal(reveal);
    });

    it('without Sponsored Products nothing is hidden', function () {
        var page = hooks(Object.assign({}, SETTINGS, { sponsoredEnabled: false }));
        page.module.htmlHead({ irios: { pageType: 'SEARCH' } });
        expect(inHead(page, 'irios/antiFlicker')).to.equal(undefined);
    });

    it('at the end of the page: the configuration and every storefront file', function () {
        var page = hooks(SETTINGS);

        page.module.afterFooter({ irios: { pageType: 'SEARCH', searchQuery: 'bag' }, iriosEvents: [{ id: 'search', value: 'bag' }] });

        var model = page.rendered[0].model;
        expect(page.rendered[0].template).to.equal('irios/footer');
        expect(model.iriosScripts).to.deep.equal(page.module.SCRIPTS.map(function (name) {
            return '/static/js/' + name;
        }));
        // The base goes first: it publishes what the rest use
        expect(page.module.SCRIPTS[0]).to.equal('irios.js');
        var config = JSON.parse(model.iriosJson);
        expect(config.page).to.deep.equal({ pageType: 'SEARCH', searchQuery: 'bag' });
        expect(config.events).to.deep.equal([{ id: 'search', value: 'bag' }]);
        expect(config.urls.context).to.equal('/Irios-Context');
        expect(config.urls.revoke).to.equal('/Irios-Revoke');
        expect(config.urls.cards).to.equal('/Irios-Cards');
        expect(config.selectors.grid).to.contain('.product-grid');
        expect(config.adInfo.title).to.equal('About this ad');
        // The push ad unit in IRIOS Media must point to this URL; no scope (the browser uses its directory)
        expect(config.push.serviceWorker).to.equal('/irios-sw');
        expect(config.push).to.not.have.property('scope');
        expect(page.warnings).to.deep.equal([]);
        expect(config.language).to.equal('es-ES');
    });

    it('every auction gets a valid language: the request locale, else the site default, else none (no ads)', function () {
        var cases = [
            [{ request: 'en_GB', site: 'es_ES' }, 'en-GB'],
            [{ request: 'default', site: 'es_ES' }, 'es-ES'],
            [{ request: 'default', site: 'default' }, null],
            [{ request: 'es_419', site: 'en_US' }, 'es'],
            [{ request: undefined, site: 'fr_FR' }, 'fr-FR']
        ];
        cases.forEach(function (c) {
            var page = hooks(SETTINGS, '/', c[0]);
            page.module.afterFooter({});
            expect(JSON.parse(page.rendered[0].model.iriosJson).language).to.equal(c[1], JSON.stringify(c[0]));
        });
    });

    it('push: with the pipeline alias the service worker is a storefront URL whose directory holds the pages', function () {
        var page = hooks(SETTINGS, '/s/RefArch/');

        page.module.afterFooter({});

        var config = JSON.parse(page.rendered[0].model.iriosJson);
        expect(config.push.serviceWorker).to.equal('/s/RefArch/irios-sw');
        expect(page.warnings).to.deep.equal([]);
    });

    it('push: without the pipeline alias it cannot control the storefront, so it is off on the page and logged', function () {
        var page = hooks(SETTINGS, '/on/demandware.store/Sites-RefArch-Site/en_US/');

        page.module.afterFooter({});

        var config = JSON.parse(page.rendered[0].model.iriosJson);
        expect(config.push).to.equal(null);
        expect(page.warnings).to.have.length(1);
        expect(page.warnings[0]).to.contain('pipeline alias "irios-sw"')
            .and.to.contain('/on/demandware.store/Sites-RefArch-Site/en_US/Irios-ServiceWorker');
    });

    it('push off: no service worker and nothing logged', function () {
        var page = hooks(Object.assign({}, SETTINGS, { push: null }), '/on/demandware.store/Sites-RefArch-Site/en_US/');

        page.module.afterFooter({});

        expect(JSON.parse(page.rendered[0].model.iriosJson).push).to.equal(null);
        expect(page.warnings).to.deep.equal([]);
    });

    it('without Sponsored Products there is no tiles endpoint to call', function () {
        var page = hooks(Object.assign({}, SETTINGS, { sponsoredEnabled: false, sponsoredUnits: [] }));

        page.module.afterFooter({});

        expect(JSON.parse(page.rendered[0].model.iriosJson).urls.cards).to.equal(null);
    });

    it('not configured: the storefront is exactly as it is without the cartridge', function () {
        var page = hooks({ configured: false });

        page.module.htmlHead({ irios: { pageType: 'SEARCH' } });
        page.module.afterFooter({ irios: { pageType: 'SEARCH' } });

        expect(page.rendered).to.have.length(0);
    });
});
