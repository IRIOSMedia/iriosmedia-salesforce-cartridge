'use strict';

var expect = require('chai').expect;
var storefrontConfig = require('./helpers').load('scripts/irios/storefrontConfig');

describe('storefrontConfig', function () {
    it('Salesforce locales as BCP 47', function () {
        expect(storefrontConfig.language('es_ES')).to.equal('es-ES');
        expect(storefrontConfig.language('en')).to.equal('en');
        expect(storefrontConfig.language('default')).to.equal(null);
    });

    it('the language of every auction is valid for irios-loader.js or null, never anything it would reject', function () {
        // `default` has no language: the site's default locale is used instead
        expect(storefrontConfig.language('default', 'es_ES')).to.equal('es-ES');
        expect(storefrontConfig.language('default', 'default')).to.equal(null);
        // A region irios-loader.js does not accept: the language alone
        expect(storefrontConfig.language('es_419')).to.equal('es');
        expect(storefrontConfig.language('es-es')).to.equal('es-ES');
        expect(storefrontConfig.language('', 'fr_FR')).to.equal('fr-FR');
        expect(storefrontConfig.language()).to.equal(null);
        ['es_ES', 'es_419', 'zh_Hans_CN', 'default', 'EN', 'x', ''].forEach(function (locale) {
            var tag = storefrontConfig.language(locale);
            expect(tag === null || /^[a-z]{2,3}(-[A-Z]{2,3})?$/.test(tag)).to.equal(true, locale + ' → ' + tag);
        });
        var config = storefrontConfig.build({ jsDomain: 'shop.iriosmedia.online', storeId: 42, display: [] },
            undefined, undefined, { context: '/ctx' }, 'default', { defaultLocale: 'en_GB' });
        expect(config.language).to.equal('en-GB');
    });

    it('only site settings and the page context (no visitor data, pages are cached)', function () {
        var config = storefrontConfig.build({
            jsDomain: 'shop.iriosmedia.online', storeId: 42, consentMode: 'sfra',
            sponsoredEnabled: false, displayEnabled: false, display: [], push: null
        }, undefined, undefined, { context: '/ctx' }, 'es_ES');
        expect(config.page).to.deep.equal({ pageType: '' });
        expect(config.events).to.deep.equal([]);
        expect(config.sponsored).to.equal(null);
        expect(config.sensitiveSearch).to.equal(false);
        expect(Object.keys(config)).to.not.include('uids');
        var sensitive = storefrontConfig.build({ jsDomain: 'shop.iriosmedia.online', storeId: 42, sensitiveSearch: true, display: [] },
            { pageType: 'CATEGORY', category: ['Health'], sensitive: true }, [], { context: '/ctx' }, 'es_ES');
        expect(sensitive.sensitiveSearch).to.equal(true);
        expect(sensitive.page.sensitive).to.equal(true);
    });

    it('the page events reach the hook as an array, a Java list or an array-like (the pdict converts them)', function () {
        var events = [{ id: 'search', value: 'shirt' }, null, { id: 'category-view', value: 'Mens > Shorts' }];
        var javaList = { size: function () { return 3; }, toArray: function () { return events; } };
        var arrayLike = { length: 3, 0: events[0], 1: null, 2: events[2] };
        var javaGetOnly = { length: 3, get: function (i) { return events[i]; } };
        [events, javaList, arrayLike, javaGetOnly].forEach(function (value) {
            expect(storefrontConfig.plainEvents(value)).to.deep.equal([events[0], events[2]]);
        });
        expect(storefrontConfig.plainEvents(undefined)).to.deep.equal([]);
        expect(storefrontConfig.plainEvents('nope')).to.deep.equal([]);
    });

    it('what only the server knows travels with the configuration', function () {
        var settings = {
            jsDomain: 'shop.irios.test', storeId: 42, consentMode: 'sfra',
            sponsoredEnabled: true, sponsoredUnits: [{ adUnit: 7, auth: 'a', positions: [1] }], sponsoredLabel: 'Advertisement',
            keepSingleResult: true, displayEnabled: false, display: [], displayInGridAfter: 6,
            push: { id: 9, auth: 'p', trigger: 'after_pages', afterPages: 2, repeatDays: 30 }
        };
        var extras = {
            selectors: { grid: '.my-grid' },
            adInfo: { title: 'Why you see this ad' },
            serviceWorker: '/s/RefArch/irios-sw'
        };

        var config = storefrontConfig.build(settings, { pageType: 'SEARCH' }, [], { context: '/c', cards: '/cards' }, 'es_ES', extras);

        expect(config.selectors.grid).to.equal('.my-grid');
        expect(config.adInfo.title).to.equal('Why you see this ad');
        expect(config.urls.cards).to.equal('/cards');
        // The URL of the pipeline alias, the one the push ad unit in IRIOS Media points to; no scope: it is registered
        // with the default one, as the IRIOS loader does
        expect(config.push.serviceWorker).to.equal('/s/RefArch/irios-sw');
        expect(config.push).to.not.have.property('scope');
        expect(settings.push.serviceWorker).to.equal(undefined); // the settings are not touched
        // Without a service worker that can control the storefront, push is left out
        expect(storefrontConfig.build(settings, null, [], {}, 'es_ES', { serviceWorker: null }).push).to.equal(null);
        expect(storefrontConfig.build(settings, null, [], {}, 'es_ES').push).to.equal(null);
    });

    it('without ads there is nothing to explain about them', function () {
        var settings = {
            jsDomain: 'shop.irios.test', storeId: 42, consentMode: 'sfra', sponsoredEnabled: false, sponsoredUnits: [],
            displayEnabled: false, display: [], displayInGridAfter: 6, push: null
        };

        var config = storefrontConfig.build(settings, null, [], { context: '/c' }, 'es_ES',
            { adInfo: { title: 'Why you see this ad' } });

        expect(config.adInfo).to.equal(null);
        expect(config.push).to.equal(null);
    });

    it('the JSON cannot close its <script> tag', function () {
        expect(storefrontConfig.toJson({ a: '</script><script>alert(1)</script>' })).to.not.contain('</script>');
    });
});
