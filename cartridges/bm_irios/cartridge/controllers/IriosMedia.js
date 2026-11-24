'use strict';

/**
 * Business Manager menu "Merchant Tools → IRIOS Media" (bm_extensions.xml): one page per group of settings of the
 * selected site (General, Sponsored Products, Display, Push Notifications), with the Sponsored Products positions and
 * the Display placements as tables. Every IRIOS Media setting is edited here; the pages write the same site
 * preferences the storefront cartridge reads, validated with the storefront's rules, and nothing while a value is
 * invalid.
 *
 * Needs int_irios in the Business Manager cartridge path after this cartridge (bm_irios:int_irios), for those rules.
 */

var ISML = require('dw/template/ISML');
var Site = require('dw/system/Site');
var Transaction = require('dw/system/Transaction');
var URLUtils = require('dw/web/URLUtils');
var CSRFProtection = require('dw/web/CSRFProtection');
var Logger = require('dw/system/Logger');
var sections = require('*/cartridge/scripts/irios/sections');
var placements = require('*/cartridge/scripts/irios/placements');
var version = require('*/cartridge/scripts/irios/version');

var TABLES = { sponsored: 'iriosSponsoredSlots', display: 'iriosDisplay' };

/**
 * The site catalog, for the sensitive categories of General: the path of names of a category (from the top-level
 * category, without the root), or null when the site catalog has no category with that ID; and the tree of its
 * categories for the checkboxes (null without a site catalog, and then the page shows a text box of IDs instead).
 */
var catalog = {
    tree: function () {
        try {
            var siteCatalog = require('dw/catalog/CatalogMgr').getSiteCatalog();
            var root = siteCatalog ? siteCatalog.getRoot() : null;
            return root ? sections.catalogTree(root) : null;
        } catch (e) {
            Logger.getLogger('irios', 'irios').error('IRIOS Media: the site catalog could not be read: {0}', e.message);
            return null;
        }
    },
    categoryPath: function (id) {
        var category = require('dw/catalog/CatalogMgr').getCategory(id);
        if (!category) {
            return null;
        }
        var names = [];
        for (var current = category; current && !current.root && names.length < 100; current = current.parent) {
            names.unshift(String(current.displayName || current.ID));
        }
        return names.length ? names.join(' > ') : String(category.displayName || category.ID);
    }
};

/** All the values of a request parameter (one per table row). */
function values(name) {
    var parameter = request.httpParameterMap.get(name);
    return parameter && parameter.submitted ? parameter.values.toArray().map(String) : [];
}

/** The submitted value of a request parameter, or null. */
function param(name) {
    var parameter = request.httpParameterMap.get(name);
    return parameter && parameter.submitted ? parameter.stringValue : null;
}

/** The rows of the page's table as stored (null for a page without one). */
function storedRows(table, preference, warnings) {
    if (!table) {
        return null;
    }
    var stored = table === 'sponsored'
        ? placements.fromPreferences(preference(TABLES.sponsored), null)
        : placements.fromPreferences(null, preference(TABLES.display));
    stored.warnings.forEach(function (w) { warnings.push(w); });
    return stored[table];
}

function render(id, model) {
    var section = sections.get(id);
    var view = sections.view(id, model.form, catalog);
    ISML.renderTemplate('irios/settings', {
        section: id,
        title: section.title,
        intro: section.intro,
        tabs: sections.tabs().map(function (tab) {
            return { title: tab.title, current: tab.id === id, url: URLUtils.url('IriosMedia-' + tab.node).toString() };
        }),
        fields: view.fields,
        fieldsAfterTable: view.fieldsAfterTable,
        selectors: view.selectors,
        selectorsOpen: view.selectors.some(function (s) { return s.value !== ''; }),
        table: section.table || '',
        rows: model.rows || [],
        errors: model.errors || [],
        warnings: model.warnings || [],
        saved: model.saved === true,
        positions: placements.POSITIONS,
        formats: placements.FORMATS,
        devices: placements.DEVICES,
        siteName: Site.getCurrent().getName(),
        version: version.VERSION,
        repository: version.REPOSITORY,
        // On unless turned off: also while the site has no value yet (metadata not imported again after updating)
        checkUpdates: Site.getCurrent().getCustomPreferenceValue('iriosCheckUpdates') !== false,
        saveUrl: URLUtils.url('IriosMedia-Save' + section.node).toString()
    });
}

/** The page as the site has it stored. */
function show(id) {
    var handler = function () {
        var site = Site.getCurrent();
        var preference = function (key) { return site.getCustomPreferenceValue(key); };
        var form = sections.fromPreferences(id, preference);
        var warnings = form.warnings.slice();
        render(id, {
            form: form,
            rows: storedRows(sections.get(id).table, preference, warnings),
            warnings: warnings,
            saved: param('saved') === '1'
        });
    };
    handler.public = true;
    return handler;
}

/** Saves the page, or shows it again as typed with the errors (and saves nothing) if any value is not valid. */
function save(id) {
    var handler = function () {
        var section = sections.get(id);
        var form = sections.fromRequest(id, param, values);
        var rows = section.table ? placements.fromRequest(values)[section.table] : null;
        if (!CSRFProtection.validateRequest()) {
            render(id, { form: form, rows: rows, errors: ['The page expired before saving: nothing was saved. Save again.'] });
            return;
        }
        var errors = [];
        var preferences = {};
        var validRows = 0;
        if (section.table) {
            var only = { sponsored: [], display: [] };
            only[section.table] = rows;
            var result = placements.validate(only);
            var json = section.table === 'sponsored' ? result.sponsoredJson : result.displayJson;
            errors = errors.concat(result.errors);
            preferences[TABLES[section.table]] = json || null;
            validRows = json ? JSON.parse(json).length : 0;
        }
        var checked = sections.validate(id, form, validRows, catalog);
        errors = errors.concat(checked.errors);
        if (errors.length) {
            render(id, { form: form, rows: rows, errors: errors });
            return;
        }
        Object.keys(checked.preferences).forEach(function (key) { preferences[key] = checked.preferences[key]; });
        var site = Site.getCurrent();
        Transaction.wrap(function () {
            Object.keys(preferences).forEach(function (key) {
                site.setCustomPreferenceValue(key, preferences[key]);
            });
        });
        Logger.getLogger('irios', 'irios').info('IRIOS Media {0} settings saved for site {1}', section.title, site.getID());
        response.redirect(URLUtils.url('IriosMedia-' + section.node, 'saved', '1'));
    };
    handler.public = true;
    return handler;
}

exports.General = show('general');
exports.SaveGeneral = save('general');
exports.Sponsored = show('sponsored');
exports.SaveSponsored = save('sponsored');
exports.Display = show('display');
exports.SaveDisplay = save('display');
exports.Push = show('push');
exports.SavePush = save('push');
