'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * Business Manager menu IRIOS Media (bm_irios): every IRIOS Media setting of the site in four pages, the positions and
 * placements as tables instead of JSON. It must save exactly what the storefront accepts (int_irios settingsCore), and
 * nothing at all when a value is not valid.
 */

var core = helpers.load('scripts/irios/settingsCore');
var selectorsModule = helpers.load('scripts/irios/selectors');
var placements = helpers.loadBm('scripts/irios/placements', { '*/cartridge/scripts/irios/settingsCore': core });
var sections = helpers.loadBm('scripts/irios/sections', {
    '*/cartridge/scripts/irios/settingsCore': core,
    '*/cartridge/scripts/irios/selectors': selectorsModule
});

describe('bm_irios placements', function () {
    it('shows what the site has stored, including rows the storefront would drop', function () {
        var stored = placements.fromPreferences(
            '[{"position": 1, "id": 12, "auth": "a"}, {"position": 99, "id": 12, "auth": "a"}]',
            '[{"tag": "plp", "id": 31, "auth": "b", "position": "category_sidebar", "device": "desktop"}, {"tag": "x"}]'
        );
        expect(stored.sponsored).to.deep.equal([
            { position: '1', id: '12', auth: 'a' },
            { position: '99', id: '12', auth: 'a' }
        ]);
        expect(stored.display[0]).to.deep.equal({
            tag: 'plp', format: 'image', device: 'desktop', id: '31', auth: 'b', position: 'category_sidebar'
        });
        expect(stored.display[1]).to.deep.equal({ tag: 'x', format: 'image', device: 'all', id: '', auth: '', position: '' });
        expect(stored.warnings).to.deep.equal([]);
    });

    it('shows empty tables, with a warning, when a stored value is not a JSON list', function () {
        var stored = placements.fromPreferences('{"position": 1}', 'not json');
        expect(stored.sponsored).to.deep.equal([]);
        expect(stored.display).to.deep.equal([]);
        expect(stored.warnings).to.have.length(2);
        expect(placements.fromPreferences(null, '').warnings).to.deep.equal([]);
    });

    it('rebuilds the rows from the form, one value per column in table order', function () {
        var params = {
            sponsoredPosition: ['2', '1'], sponsoredId: ['12', '12'], sponsoredAuth: ['a', 'a'],
            displayTag: ['plp'], displayFormat: ['video'], displayDevice: ['mobile'],
            displayId: ['31'], displayAuth: ['b'], displayPosition: ['category_in_grid']
        };
        var tables = placements.fromRequest(function (name) { return params[name]; });
        expect(tables.sponsored).to.deep.equal([{ position: '2', id: '12', auth: 'a' }, { position: '1', id: '12', auth: 'a' }]);
        expect(tables.display).to.deep.equal([
            { tag: 'plp', format: 'video', device: 'mobile', id: '31', auth: 'b', position: 'category_in_grid' }
        ]);
        expect(placements.fromRequest(function () { return undefined; })).to.deep.equal({ sponsored: [], display: [] });
    });

    it('saves the same JSON the storefront reads, sorted and without empty rows', function () {
        var result = placements.validate({
            sponsored: [{ position: '2', id: '12', auth: 'a' }, { position: '', id: '', auth: '' }, { position: '1', id: '13', auth: 'b' }],
            display: [{ tag: 'PLP', format: 'image', device: 'all', id: '31', auth: 'c', position: '' }]
        });
        expect(result.errors).to.deep.equal([]);
        expect(JSON.parse(result.sponsoredJson)).to.deep.equal([
            { position: 1, id: 13, auth: 'b' },
            { position: 2, id: 12, auth: 'a' }
        ]);
        expect(JSON.parse(result.displayJson)).to.deep.equal([
            { tag: 'plp', format: 'image', device: 'all', id: 31, auth: 'c', position: '' }
        ]);
        // What it saves, the storefront accepts as is
        var errors = [];
        expect(core.sponsoredSlots(JSON.parse(result.sponsoredJson), errors)).to.have.length(2);
        expect(core.display(JSON.parse(result.displayJson), errors)).to.have.length(1);
        expect(errors).to.deep.equal([]);
    });

    it('empty tables are saved as empty preferences', function () {
        var result = placements.validate({ sponsored: [], display: [] });
        expect(result).to.deep.equal({ errors: [], sponsoredJson: '', displayJson: '' });
    });

    it('lists every invalid row, prefixed with its table', function () {
        var result = placements.validate({
            sponsored: [{ position: '1', id: '12', auth: 'a' }, { position: '1', id: '13', auth: 'b' }, { position: '0', id: '1', auth: 'x' }],
            display: [{ tag: 'Bad tag', format: 'image', device: 'all', id: '1', auth: 'a', position: '' },
                { tag: 'ok', format: 'image', device: 'all', id: '', auth: 'a', position: '' }]
        });
        expect(result.errors).to.have.length(4);
        expect(result.errors.filter(function (e) { return e.indexOf('Sponsored Products: ') === 0; })).to.have.length(2);
        expect(result.errors.filter(function (e) { return e.indexOf('Display: ') === 0; })).to.have.length(2);
    });

    it('offers the positions, formats and devices with the names shared by every integration', function () {
        expect(placements.POSITIONS.map(function (p) { return p.value; })).to.deep.equal(core.DISPLAY_POSITIONS);
        expect(placements.POSITIONS.map(function (p) { return p.label; })).to.deep.equal([
            'Manual only', 'Category: sidebar', 'Category: top', 'Category: in grid', 'Category: bottom', 'Product: description', 'Product: related'
        ]);
        expect(placements.FORMATS.map(function (f) { return f.value; })).to.deep.equal(Object.keys(core.DISPLAY_FORMATS));
        expect(placements.DEVICES.map(function (d) { return d.value; })).to.deep.equal(core.DISPLAY_DEVICES);
    });
});


describe('bm_irios sections', function () {
    function form(id, values, given) {
        return sections.fromRequest(id, function (name) {
            if (name.indexOf('selector_') === 0) {
                return (given || {})[name.slice(9)] || null;
            }
            return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : null;
        });
    }

    it('has a page per group, in menu order, and every storefront setting is on one of them', function () {
        expect(sections.tabs().map(function (t) { return t.node; })).to.deep.equal(['General', 'Sponsored', 'Display', 'Push']);
        var edited = ['general', 'sponsored', 'display', 'push']
            .reduce(function (all, id) { return all.concat(sections.keys(id)); }, ['iriosSponsoredSlots', 'iriosDisplay']);
        var read = [
            'iriosEnabled', 'iriosJsDomain', 'iriosStoreId', 'iriosConsentMode',
            'iriosSponsoredEnabled', 'iriosSponsoredSlots', 'iriosSponsoredLabel', 'iriosKeepSingleResult',
            'iriosDisplayEnabled', 'iriosDisplay', 'iriosDisplayInGridAfter', 'iriosSelectors',
            'iriosPushEnabled', 'iriosPushAdUnit', 'iriosPushAuth', 'iriosPushTrigger', 'iriosPushAfterPages', 'iriosPushRepeatDays',
            'iriosSensitiveCategories', 'iriosSensitiveSearch',
            'iriosCheckUpdates' // read by the Business Manager pages themselves
        ];
        expect(edited.slice().sort()).to.deep.equal(read.slice().sort());
        expect(function () { sections.get('nope'); }).to.throw();
    });

    it('offers the consent modes and the theme selectors the storefront knows', function () {
        var consent = sections.SECTIONS.general.fields.filter(function (f) { return f.key === 'iriosConsentMode'; })[0];
        expect(consent.options.map(function (o) { return o.value; })).to.deep.equal(core.CONSENT_MODES);
        expect(sections.SELECTORS.map(function (s) { return s.name; })).to.deep.equal(Object.keys(selectorsModule.DEFAULTS));
    });

    it('shows the stored values: booleans, enum values and numbers as text', function () {
        var prefs = { iriosEnabled: true, iriosJsDomain: 'shop.iriosmedia.online', iriosStoreId: '7', iriosConsentMode: { value: 'external' } };
        var stored = sections.fromPreferences('general', function (key) { return prefs[key]; });
        expect(stored.values).to.deep.equal({
            iriosEnabled: true, iriosJsDomain: 'shop.iriosmedia.online', iriosStoreId: '7', iriosConsentMode: 'external',
            iriosSensitiveCategories: '', iriosSensitiveSearch: false, iriosCheckUpdates: true
        });
        var push = sections.fromPreferences('push', function (key) { return key === 'iriosPushAfterPages' ? 3 : null; });
        expect(push.values.iriosPushEnabled).to.equal(false);
        expect(push.values.iriosPushAfterPages).to.equal('3');
    });

    it('General: saves what turns the storefront on, the domain without scheme', function () {
        var result = sections.validate('general', form('general', {
            iriosEnabled: 'true', iriosJsDomain: 'https://Shop.IriosMedia.online/', iriosStoreId: '12', iriosConsentMode: 'always'
        }), 0);
        expect(result.errors).to.deep.equal([]);
        expect(result.preferences).to.deep.equal({
            iriosEnabled: true, iriosJsDomain: 'shop.iriosmedia.online', iriosStoreId: '12', iriosConsentMode: 'always',
            iriosSensitiveCategories: null, iriosSensitiveSearch: false, iriosCheckUpdates: false
        });
        var settings = core.build(result.preferences);
        expect(settings.configured).to.equal(true);
        expect(settings.consentMode).to.equal('always');
    });

    it('General: an unchecked box turns it off, and empty fields are cleared', function () {
        var result = sections.validate('general', form('general', { iriosJsDomain: '', iriosStoreId: '', iriosConsentMode: 'sfra' }), 0);
        expect(result.errors).to.deep.equal([]);
        expect(result.preferences).to.deep.equal({
            iriosEnabled: false, iriosJsDomain: null, iriosStoreId: null, iriosConsentMode: 'sfra',
            iriosSensitiveCategories: null, iriosSensitiveSearch: false, iriosCheckUpdates: false
        });
    });

    it('General: invalid values, or enabling without domain and store, save nothing', function () {
        var invalid = sections.validate('general', form('general', {
            iriosJsDomain: 'not a domain', iriosStoreId: '-3', iriosConsentMode: 'whatever'
        }), 0);
        expect(invalid.errors).to.have.length(3);
        var missing = sections.validate('general', form('general', { iriosEnabled: 'true', iriosConsentMode: 'sfra' }), 0);
        expect(missing.errors).to.deep.equal(['To enable IRIOS Media, fill in the IRIOS Media domain and the Store ID']);
    });

    describe('General: privacy', function () {
        var paths = { health: 'Health', allergy: 'Health > Allergy' };
        var catalog = { categoryPath: function (id) { return paths[id] || null; } };

        it('saves the sensitive categories one per line, without blanks or repetitions, and the search setting', function () {
            var result = sections.validate('general', form('general', {
                iriosConsentMode: 'sfra', iriosSensitiveCategories: ' health\r\n\nallergy, health\n', iriosSensitiveSearch: 'true'
            }), 0, catalog);
            expect(result.errors).to.deep.equal([]);
            expect(result.preferences).to.include({ iriosSensitiveCategories: 'health\nallergy', iriosSensitiveSearch: true });
            var settings = core.build(result.preferences);
            expect(settings.sensitiveCategories).to.deep.equal(['health', 'allergy']);
            expect(settings.sensitiveSearch).to.equal(true);
        });

        it('a category the site catalog does not have saves nothing', function () {
            var result = sections.validate('general', form('general', {
                iriosConsentMode: 'sfra', iriosSensitiveCategories: 'health\nnope'
            }), 0, catalog);
            expect(result.errors).to.deep.equal(['Sensitive categories: there is no category "nope" in the site catalog']);
            var tooLong = sections.validate('general', form('general', {
                iriosConsentMode: 'sfra', iriosSensitiveCategories: new Array(1001).join('health\n') + 'x'.repeat(4000)
            }), 0, { categoryPath: function () { return 'Any'; } });
            expect(tooLong.errors).to.deep.equal(['Sensitive categories: at most 4000 characters']);
        });

        it('shows each category with its path in the catalog, under a Privacy heading', function () {
            var stored = sections.fromPreferences('general', function (key) {
                return key === 'iriosSensitiveCategories' ? 'allergy\nold' : null;
            });
            var field = sections.view('general', stored, catalog).fields.filter(function (f) {
                return f.key === 'iriosSensitiveCategories';
            })[0];
            expect(field).to.include({ kind: 'categories', group: 'Privacy', value: 'allergy\nold' });
            expect(field.categories).to.deep.equal([{ id: 'allergy', path: 'Health > Allergy' }, { id: 'old', path: null }]);
            expect(sections.view('general', stored).fields[0].categories).to.deep.equal([]);
        });
    });

    it('Sponsored Products: enabling needs at least one valid position', function () {
        var values = { iriosSponsoredEnabled: 'true', iriosSponsoredLabel: ' Ad ', iriosKeepSingleResult: 'true' };
        expect(sections.validate('sponsored', form('sponsored', values), 0).errors)
            .to.deep.equal(['To enable Sponsored Products, add at least one search results position']);
        var ok = sections.validate('sponsored', form('sponsored', values), 2);
        expect(ok.errors).to.deep.equal([]);
        expect(ok.preferences).to.deep.equal({ iriosSponsoredEnabled: true, iriosSponsoredLabel: 'Ad', iriosKeepSingleResult: true });
        expect(sections.validate('sponsored', form('sponsored', { iriosSponsoredLabel: new Array(42).join('x') }), 0).errors)
            .to.deep.equal(['Sponsored label: at most 40 characters']);
    });

    it('Display: stores the grid position as a number and only the theme selectors that were given', function () {
        var result = sections.validate('display', form('display', { iriosDisplayEnabled: 'true', iriosDisplayInGridAfter: '4' },
            { grid: ' .my-grid ', item: '' }), 1);
        expect(result.errors).to.deep.equal([]);
        expect(result.preferences.iriosDisplayInGridAfter).to.equal(4);
        expect(JSON.parse(result.preferences.iriosSelectors)).to.deep.equal({ grid: '.my-grid' });
        expect(selectorsModule.build(result.preferences.iriosSelectors).grid).to.equal('.my-grid');
        expect(sections.validate('display', form('display', {}), 0).preferences.iriosSelectors).to.equal(null);
    });

    it('Display: rejects a grid position out of range, a selector that is not CSS and enabling without placements', function () {
        var result = sections.validate('display', form('display', { iriosDisplayEnabled: 'true', iriosDisplayInGridAfter: '0' },
            { sidebar: '<script>' }), 0);
        expect(result.errors).to.deep.equal([
            'Grid: after product: a number from 1 to 100',
            'To enable Display, add at least one placement',
            'Theme selectors: "Category sidebar" is not a CSS selector'
        ]);
    });

    it('Display: shows the stored selectors, the SFRA default as placeholder, and warns about a stored value that is not JSON', function () {
        var stored = sections.fromPreferences('display', function (key) {
            return key === 'iriosSelectors' ? '{"grid": ".g", "unknown": "x", "item": 3}' : null;
        });
        expect(stored.selectors).to.deep.equal({ grid: '.g' });
        var view = sections.view('display', stored);
        expect(view.selectors[0]).to.include({ name: 'grid', value: '.g', placeholder: selectorsModule.DEFAULTS.grid });
        expect(view.selectors[1].value).to.equal('');
        expect(view.fields.map(function (f) { return f.key; })).to.deep.equal(['iriosDisplayEnabled']);
        // After the Placements table, as in the other integrations
        expect(view.fieldsAfterTable.map(function (f) { return f.key; })).to.deep.equal(['iriosDisplayInGridAfter']);
        var broken = sections.fromPreferences('display', function (key) { return key === 'iriosSelectors' ? '[1]' : null; });
        expect(broken.warnings).to.have.length(1);
        expect(sections.view('general', broken).selectors).to.deep.equal([]);
    });

    it('Push: saves what the storefront reads, and enabling needs the ad unit', function () {
        var result = sections.validate('push', form('push', {
            iriosPushEnabled: 'true', iriosPushAdUnit: '44', iriosPushAuth: 'k', iriosPushTrigger: 'after_pages',
            iriosPushAfterPages: '3', iriosPushRepeatDays: '0'
        }), 0);
        expect(result.errors).to.deep.equal([]);
        expect(core.push(result.preferences, [])).to.deep.equal({ id: 44, auth: 'k', trigger: 'after_pages', afterPages: 3, repeatDays: 0 });
        expect(sections.validate('push', form('push', { iriosPushEnabled: 'true', iriosPushTrigger: 'after_purchase' }), 0).errors)
            .to.deep.equal(['To enable Push Notifications, fill in the Ad unit ID and the Ad unit auth']);
        expect(sections.validate('push', form('push', { iriosPushRepeatDays: '10000', iriosPushAfterPages: 'x' }), 0).errors)
            .to.have.length(2);
    });

});

describe('bm_irios IriosMedia controller', function () {
    var root = { ID: 'root', root: true };
    var health = { ID: 'health', displayName: 'Health', parent: root };
    var categories = { health: health, allergy: { ID: 'allergy', displayName: 'Allergy', parent: health }, root: root };
    var prefs;
    var rendered;
    var redirected;
    var transactions;
    var csrfValid;
    var params;

    function collection(list) {
        return { toArray: function () { return list.slice(); } };
    }

    function controller() {
        return helpers.loadBm('controllers/IriosMedia', {
            'dw/template/ISML': { renderTemplate: function (template, model) { rendered = { template: template, model: model }; } },
            'dw/system/Site': {
                getCurrent: function () {
                    return {
                        getName: function () { return 'RefArch'; },
                        getID: function () { return 'RefArch'; },
                        getCustomPreferenceValue: function (key) { return prefs[key]; },
                        setCustomPreferenceValue: function (key, value) {
                            if (transactions < 1) {
                                throw new Error('outside a transaction');
                            }
                            prefs[key] = value;
                        }
                    };
                }
            },
            'dw/system/Transaction': {
                wrap: function (fn) {
                    transactions += 1;
                    try {
                        fn();
                    } finally {
                        transactions -= 1;
                    }
                }
            },
            'dw/web/URLUtils': { url: function (action, k, v) { return { toString: function () { return '/' + action + (k ? '?' + k + '=' + v : ''); } }; } },
            'dw/web/CSRFProtection': { validateRequest: function () { return csrfValid; } },
            'dw/system/Logger': { getLogger: function () { return { info: function () {} }; } },
            'dw/catalog/CatalogMgr': { getCategory: function (id) { return categories[id] || null; } },
            '*/cartridge/scripts/irios/sections': sections,
            '*/cartridge/scripts/irios/placements': placements,
            '*/cartridge/scripts/irios/version': helpers.loadBm('scripts/irios/version')
        });
    }

    beforeEach(function () {
        prefs = {
            iriosEnabled: false,
            iriosConsentMode: { value: 'sfra' },
            iriosSponsoredEnabled: true,
            iriosSponsoredSlots: '[{"position": 1, "id": 12, "auth": "a"}]',
            iriosDisplay: ''
        };
        rendered = null;
        redirected = null;
        transactions = 0;
        csrfValid = true;
        params = {};
        global.request = {
            httpParameterMap: {
                get: function (name) {
                    var list = params[name];
                    return {
                        submitted: list !== undefined,
                        values: collection(list || []),
                        stringValue: list ? list[0] : null
                    };
                }
            }
        };
        global.response = { redirect: function (url) { redirected = String(url); } };
    });

    afterEach(function () {
        delete global.request;
        delete global.response;
    });

    it('every page shows the installed version and asks for new ones unless turned off', function () {
        var c = controller();
        c.General();
        expect(rendered.model.version).to.equal(require('../../package.json').version);
        expect(rendered.model.repository).to.equal('IRIOSMedia/iriosmedia-salesforce-cartridge');
        expect(rendered.model.checkUpdates, 'no value yet: on').to.equal(true);
        var field = rendered.model.fields.filter(function (f) { return f.key === 'iriosCheckUpdates'; })[0];
        expect(field.value, 'shown checked while the site has no value').to.equal(true);
        prefs.iriosCheckUpdates = false;
        c.Push();
        expect(rendered.model.checkUpdates).to.equal(false);
        c.General();
        expect(rendered.model.fields.filter(function (f) { return f.key === 'iriosCheckUpdates'; })[0].value).to.equal(false);
    });

    it('every page and save is public, and each page links to the others', function () {
        var c = controller();
        ['General', 'SaveGeneral', 'Sponsored', 'SaveSponsored', 'Display', 'SaveDisplay', 'Push', 'SavePush'].forEach(function (name) {
            expect(c[name].public, name).to.equal(true);
        });
        c.Push();
        expect(rendered.template).to.equal('irios/settings');
        expect(rendered.model.tabs.map(function (t) { return t.url; }))
            .to.deep.equal(['/IriosMedia-General', '/IriosMedia-Sponsored', '/IriosMedia-Display', '/IriosMedia-Push']);
        expect(rendered.model.tabs.filter(function (t) { return t.current; })[0].title).to.equal('Push Notifications');
        expect(rendered.model.saveUrl).to.equal('/IriosMedia-SavePush');
        expect(rendered.model.table).to.equal('');
    });

    it('Sponsored shows its fields and its table as stored, and the saved notice after a save', function () {
        var c = controller();
        c.Sponsored();
        expect(rendered.model.siteName).to.equal('RefArch');
        expect(rendered.model.table).to.equal('sponsored');
        expect(rendered.model.rows).to.deep.equal([{ position: '1', id: '12', auth: 'a' }]);
        expect(rendered.model.fields[0]).to.include({ key: 'iriosSponsoredEnabled', value: true });
        expect(rendered.model.saved).to.equal(false);
        expect(rendered.model.positions).to.have.length(7);

        params = { saved: ['1'] };
        c.Sponsored();
        expect(rendered.model.saved).to.equal(true);
    });

    it('General saves its settings in a transaction and goes back to the page', function () {
        params = { iriosEnabled: ['true'], iriosJsDomain: ['shop.iriosmedia.online'], iriosStoreId: ['5'], iriosConsentMode: ['external'] };
        controller().SaveGeneral();
        expect(rendered).to.equal(null);
        expect(redirected).to.equal('/IriosMedia-General?saved=1');
        expect(prefs).to.include({ iriosEnabled: true, iriosJsDomain: 'shop.iriosmedia.online', iriosStoreId: '5', iriosConsentMode: 'external' });
        // Other pages' settings are untouched
        expect(prefs.iriosSponsoredSlots).to.equal('[{"position": 1, "id": 12, "auth": "a"}]');
    });

    it('General shows the sensitive categories with their path in the site catalog, and saves only existing ones', function () {
        prefs.iriosSensitiveCategories = 'allergy\nroot';
        var c = controller();
        c.General();
        var field = rendered.model.fields.filter(function (f) { return f.key === 'iriosSensitiveCategories'; })[0];
        expect(field.categories).to.deep.equal([{ id: 'allergy', path: 'Health > Allergy' }, { id: 'root', path: 'root' }]);

        params = { iriosConsentMode: ['sfra'], iriosSensitiveCategories: ['health\nmissing'], iriosSensitiveSearch: ['true'] };
        c.SaveGeneral();
        expect(redirected).to.equal(null);
        expect(rendered.model.errors).to.deep.equal(['Sensitive categories: there is no category "missing" in the site catalog']);
        expect(prefs.iriosSensitiveCategories).to.equal('allergy\nroot');

        params = { iriosConsentMode: ['sfra'], iriosSensitiveCategories: ['health'], iriosSensitiveSearch: ['true'] };
        c.SaveGeneral();
        expect(redirected).to.equal('/IriosMedia-General?saved=1');
        expect(prefs).to.include({ iriosSensitiveCategories: 'health', iriosSensitiveSearch: true });
    });

    it('Display saves its fields, its table and the selectors together', function () {
        params = {
            iriosDisplayEnabled: ['true'], iriosDisplayInGridAfter: ['8'], selector_grid: ['.g'],
            displayTag: ['plp'], displayFormat: ['image'], displayDevice: ['desktop'],
            displayId: ['31'], displayAuth: ['b'], displayPosition: ['category_sidebar']
        };
        controller().SaveDisplay();
        expect(redirected).to.equal('/IriosMedia-Display?saved=1');
        expect(prefs.iriosDisplayEnabled).to.equal(true);
        expect(prefs.iriosDisplayInGridAfter).to.equal(8);
        expect(JSON.parse(prefs.iriosSelectors)).to.deep.equal({ grid: '.g' });
        expect(JSON.parse(prefs.iriosDisplay)).to.deep.equal([
            { tag: 'plp', format: 'image', device: 'desktop', id: 31, auth: 'b', position: 'category_sidebar' }
        ]);
        expect(prefs.iriosSponsoredSlots).to.equal('[{"position": 1, "id": 12, "auth": "a"}]');
    });

    it('Sponsored with an invalid row, or enabled without rows, saves nothing and shows the page as typed', function () {
        params = { iriosSponsoredEnabled: ['true'], sponsoredPosition: ['1', '1'], sponsoredId: ['12', '13'], sponsoredAuth: ['a', 'b'] };
        controller().SaveSponsored();
        expect(redirected).to.equal(null);
        expect(prefs.iriosSponsoredSlots).to.equal('[{"position": 1, "id": 12, "auth": "a"}]');
        expect(rendered.model.errors).to.deep.equal(['Sponsored Products: Duplicate position 1']);
        expect(rendered.model.rows).to.have.length(2);

        params = { iriosSponsoredEnabled: ['true'] };
        controller().SaveSponsored();
        expect(redirected).to.equal(null);
        expect(rendered.model.errors).to.deep.equal(['To enable Sponsored Products, add at least one search results position']);
        expect(prefs.iriosSponsoredEnabled).to.equal(true);
        expect(prefs.iriosSponsoredSlots).to.equal('[{"position": 1, "id": 12, "auth": "a"}]');
    });

    it('a save with an expired form (CSRF) saves nothing', function () {
        csrfValid = false;
        params = { iriosEnabled: ['true'], iriosJsDomain: ['shop.iriosmedia.online'], iriosStoreId: ['5'] };
        controller().SaveGeneral();
        expect(redirected).to.equal(null);
        expect(prefs.iriosEnabled).to.equal(false);
        expect(rendered.model.errors[0]).to.contain('nothing was saved');
        expect(rendered.model.fields[1].value).to.equal('shop.iriosmedia.online');
    });
});

describe('bm_irios version', function () {
    it('is the version of package.json, an x.y.z with its section in the CHANGELOG (or Unreleased before tagging)', function () {
        var version = helpers.loadBm('scripts/irios/version').VERSION;
        expect(version).to.equal(require('../../package.json').version);
        expect(version).to.match(/^\d+\.\d+\.\d+$/);
        var changelog = require('fs').readFileSync(require('path').join(__dirname, '../../CHANGELOG.md'), 'utf8');
        var first = /^## (\S+)/m.exec(changelog)[1];
        expect(['Unreleased', version]).to.include(first);
    });
});
