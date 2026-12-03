'use strict';

var expect = require('chai').expect;
var core = require('./helpers').load('scripts/irios/settingsCore');

var BASE = { iriosEnabled: true, iriosJsDomain: 'https://shop.iriosmedia.online/', iriosStoreId: '42' };

describe('settingsCore', function () {
    it('is configured only when enabled, with a valid domain and store id', function () {
        expect(core.build(BASE)).to.include({ configured: true, jsDomain: 'shop.iriosmedia.online', storeId: 42 });
        expect(core.build(Object.assign({}, BASE, { iriosEnabled: false })).configured).to.equal(false);
        var bad = core.build(Object.assign({}, BASE, { iriosJsDomain: 'not a domain', iriosStoreId: 'x' }));
        expect(bad.configured).to.equal(false);
        expect(bad.errors).to.have.length(2);
    });

    it('defaults the consent mode to sfra', function () {
        expect(core.build(BASE).consentMode).to.equal('sfra');
        expect(core.build(Object.assign({}, BASE, { iriosConsentMode: 'external' })).consentMode).to.equal('external');
        expect(core.build(Object.assign({}, BASE, { iriosConsentMode: 'google_consent_mode' })).consentMode).to.equal('google_consent_mode');
        expect(core.build(Object.assign({}, BASE, { iriosConsentMode: 'whatever' })).consentMode).to.equal('sfra');
    });

    it('validates the sponsored slots and groups them by ad unit', function () {
        var errors = [];
        var slots = core.sponsoredSlots([
            { position: 3, id: 7, auth: 'a' },
            { position: '1', id: '7', auth: 'a' },
            { position: 2, id: 8, auth: 'b' },
            { position: 1, id: 9, auth: 'c' }, // duplicate
            { position: 51, id: 9, auth: 'c' }, // out of range
            { position: 4, id: 9, auth: '' }, // no auth
            {} // empty row: ignored
        ], errors);
        expect(slots.map(function (s) { return s.position; })).to.deep.equal([1, 2, 3]);
        expect(errors).to.have.length(3);
        expect(core.sponsoredUnits(slots)).to.deep.equal([
            { adUnit: 7, auth: 'a', positions: [1, 3] },
            { adUnit: 8, auth: 'b', positions: [2] }
        ]);
    });

    it('sponsored products need the switch and at least one slot', function () {
        var on = core.build(Object.assign({}, BASE, {
            iriosSponsoredEnabled: true, iriosSponsoredSlots: '[{"position":1,"id":7,"auth":"a"}]'
        }));
        expect(on.sponsoredEnabled).to.equal(true);
        var noSlots = core.build(Object.assign({}, BASE, { iriosSponsoredEnabled: true, iriosSponsoredSlots: 'not json' }));
        expect(noSlots.sponsoredEnabled).to.equal(false);
        expect(noSlots.errors[0]).to.match(/not a JSON list/);
    });

    it('validates display placements: tag, format, id, auth and position', function () {
        var errors = [];
        var list = core.display([
            { tag: 'PLP', id: 1, auth: 'a', position: 'category_after_products' }, // no format: image
            { tag: 'pdp-video', format: 'video', id: 5, auth: 'e', position: 'product_before_description' },
            { tag: 'plp', id: 2, auth: 'b' },
            { tag: 'bad tag', id: 3, auth: 'c' },
            { tag: 'pdp', id: 4, auth: 'd', position: 'header' },
            { tag: 'gif', format: 'gif', id: 6, auth: 'f' },
            { tag: 'grid-mobile', device: 'mobile', id: 7, auth: 'g', position: 'category_in_grid' },
            { tag: 'tv', device: 'tv', id: 8, auth: 'h' }
        ], errors);
        expect(list).to.deep.equal([
            { tag: 'plp', format: 'image', type: 'banner', device: 'all', id: 1, auth: 'a', position: 'category_after_products' },
            { tag: 'pdp-video', format: 'video', type: 'video', device: 'all', id: 5, auth: 'e', position: 'product_before_description' },
            { tag: 'grid-mobile', format: 'image', type: 'banner', device: 'mobile', id: 7, auth: 'g', position: 'category_in_grid' }
        ]);
        expect(errors).to.have.length(5);
    });

    it('the category sidebar is desktop only: saving rejects other devices, a stored row for all is read as desktop', function () {
        var rows = [
            { tag: 'side-all', device: 'all', id: 1, auth: 'a', position: 'category_sidebar' },
            { tag: 'side-mobile', device: 'mobile', id: 2, auth: 'b', position: 'category_sidebar' },
            { tag: 'side-desktop', device: 'desktop', id: 3, auth: 'c', position: 'category_sidebar' }
        ];
        var saveErrors = [];
        expect(core.display(rows, saveErrors, true).map(function (p) { return p.tag; })).to.deep.equal(['side-desktop']);
        expect(saveErrors).to.have.length(2);
        expect(saveErrors[0]).to.contain('only shown on desktop');

        var read = core.display(rows, []);
        expect(read.map(function (p) { return p.tag + ':' + p.device; })).to.deep.equal(['side-all:desktop', 'side-desktop:desktop']);
    });

    it('the home page has no automatic position: it is placed by hand, every home page is different', function () {
        expect(core.DISPLAY_POSITIONS).to.deep.equal(['', 'category_before_products', 'category_in_grid',
            'category_after_products', 'category_sidebar', 'product_before_description', 'product_before_related']);
    });

    it('a placement saved with a home page position of an earlier version is read as Manual only, not dropped', function () {
        [false, true].forEach(function (strict) {
            var errors = [];
            var list = core.display([
                { tag: 'home-main', device: 'desktop', id: 1, auth: 'a', position: 'home_main' },
                { tag: 'home-main-mobile', device: 'mobile', id: 2, auth: 'b', position: 'home_main' },
                { tag: 'home-secondary', id: 3, auth: 'c', position: 'home_secondary' },
                { tag: 'home-top', id: 4, auth: 'd', position: 'home_top' }
            ], errors, strict);
            expect(list.map(function (p) { return p.tag + ':' + p.device + ':' + p.position; })).to.deep.equal([
                'home-main:desktop:', 'home-main-mobile:mobile:', 'home-secondary:all:'
            ]);
            expect(errors).to.deep.equal(['Placement "home-top": unknown position "home_top"']);
        });
    });

    it('push: only when enabled, with ad unit ID and auth; after a purchase unless after_pages', function () {
        var errors = [];
        var on = { iriosPushEnabled: true, iriosPushAdUnit: '5', iriosPushAuth: 'x' };
        expect(core.push(on, errors)).to.deep.equal({ id: 5, auth: 'x', trigger: 'after_purchase', afterPages: 2, repeatDays: 30 });
        expect(core.push(Object.assign({}, on, { iriosPushTrigger: 'after_pages', iriosPushAfterPages: 3, iriosPushRepeatDays: 0 }), errors))
            .to.deep.equal({ id: 5, auth: 'x', trigger: 'after_pages', afterPages: 3, repeatDays: 0 });
        expect(core.push(Object.assign({}, on, { iriosPushEnabled: false }), errors)).to.equal(null);
        expect(core.push({ iriosPushEnabled: true, iriosPushAdUnit: '5' }, errors)).to.equal(null);
        expect(errors).to.have.length(1);
    });

    it('privacy: sensitive category IDs one per line (commas too), no search sensitivity unless turned on', function () {
        expect(core.sensitiveCategoryIds(' health \r\nallergy,health\n\n')).to.deep.equal(['health', 'allergy']);
        expect(core.sensitiveCategoryIds(null)).to.deep.equal([]);
        var settings = core.build({ iriosSensitiveCategories: 'health', iriosSensitiveSearch: true });
        expect(settings.sensitiveCategories).to.deep.equal(['health']);
        expect(settings.sensitiveSearch).to.equal(true);
        var defaults = core.build({});
        expect(defaults.sensitiveCategories).to.deep.equal([]);
        expect(defaults.sensitiveSearch).to.equal(false);
    });
});
