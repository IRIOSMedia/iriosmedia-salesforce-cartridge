'use strict';

/**
 * The pages of the Business Manager menu "Merchant Tools → IRIOS Media" (bm_extensions.xml): General, Sponsored
 * Products, Display and Push Notifications. Each page edits its site preferences (the same ones the storefront
 * cartridge reads, see metadata/), validated with the storefront's rules (int_irios settingsCore and selectors), so
 * the merchant has every IRIOS Media setting in one place and never types JSON. The tables of Sponsored Products and
 * Display are in placements.js. Pure (no dw.* APIs) so it can be tested outside Salesforce.
 */

var core = require('*/cartridge/scripts/irios/settingsCore');
var selectors = require('*/cartridge/scripts/irios/selectors');

/** Theme selectors, in the order of the page, with what each one finds in the storefront's HTML. */
var SELECTORS = [
    { name: 'grid', label: 'Results grid', help: 'The grid of a category or of the search results. Sponsored Products go inside it.' },
    { name: 'item', label: 'Product in the grid', help: 'One product of that grid (the selector finds every one). Sponsored Products take their positions among them.' },
    { name: 'listingControls', label: 'Sorting and pagination', help: 'Sorting, result count and pagination: the "Category: bottom" placement goes after them. Not needed with Manual only placements.' },
    { name: 'sidebar', label: 'Category sidebar', help: 'The sidebar of a category page, for "Category: sidebar". Not needed with Manual only placements.' },
    { name: 'productTabs', label: 'Product description', help: 'The tabs or description of a product page, for "Product: description". Not needed with Manual only placements.' },
    { name: 'related', label: 'Related products', help: 'Related and recommended products of a product page, for "Product: related". Not needed with Manual only placements.' },
    { name: 'suggestions', label: 'Search suggestions', help: 'The live search suggestions panel, for the sponsored row at its top.' },
    { name: 'suggestionItem', label: 'Product in the suggestions', help: 'One product suggestion inside that panel: the sponsored row is a copy of it.' }
];
var SELECTORS_KEY = 'iriosSelectors';
var MAX_SELECTOR = 500;

/** Longest text a site preference of type text may store. */
var MAX_TEXT = 4000;

/**
 * Fields of each page. kind: boolean (checkbox), enum (select), domain, positiveInt, int (with min/max), text or
 * categories (IDs of the site catalog, stored one per line, chosen in a checkbox tree of the site catalog).
 * `afterTable`: shown after the page's table instead of before it (as in the other IRIOS Media integrations).
 * `group`: a heading shown before the field, which starts a group of fields.
 * `store` is the type of the site preference: 'string' for the ones defined as string, 'number' for int.
 * `defaultOn`: a boolean that counts as on while the site has no value for it (metadata not imported again yet).
 */
var SECTIONS = {
    general: {
        title: 'General',
        node: 'General',
        intro: 'Turns IRIOS Media on in this site\'s storefront. Without it, or without the IRIOS Media domain and the Store ID, the store stays exactly as without the integration.',
        fields: [
            { key: 'iriosEnabled', kind: 'boolean', label: 'Enable IRIOS Media', help: 'Sends the shopper events to IRIOS Media (only with consent) and shows its ads.' },
            { key: 'iriosJsDomain', kind: 'domain', label: 'IRIOS Media domain', placeholder: 'yourstore.iriosmedia.online', help: 'Domain of the IRIOS Media scripts, without https:// or path. Given by IRIOS Media.' },
            { key: 'iriosStoreId', kind: 'positiveInt', store: 'string', label: 'Store ID', help: 'Numeric ID of the store in IRIOS Media.' },
            {
                key: 'iriosConsentMode',
                kind: 'enum',
                label: 'Consent',
                help: 'How shopper consent is known. Without consent there is no tracker and nothing identifies the shopper; ads, if any, are contextual.',
                options: [
                    { value: 'sfra', label: 'SFRA tracking consent' },
                    { value: 'external', label: 'External consent platform (it calls window.IriosSfcc.setConsent(true | false))' },
                    { value: 'always', label: 'Always (consent handled elsewhere)' }
                ]
            },
            {
                key: 'iriosSensitiveCategories',
                kind: 'categories',
                group: 'Privacy',
                label: 'Sensitive categories',
                placeholder: 'One category ID per line',
                help: 'Categories whose products may reveal a shopper\'s health (GDPR art. 9). A marked category covers all its subcategories, also the ones created later. On their pages and the pages of their products no event is sent to IRIOS Media and ads are requested without identifiers; cart events leave their products out, and orders with any of their products are not sent to IRIOS Media.'
            },
            {
                key: 'iriosSensitiveSearch',
                kind: 'boolean',
                label: 'Treat all searches as sensitive',
                help: 'Search terms are free text and may reveal a shopper\'s health. With this on, no search event is sent to IRIOS Media and the ads of the search results and of the search box are requested without identifiers.'
            },
            {
                key: 'iriosCheckUpdates',
                kind: 'boolean',
                defaultOn: true,
                group: 'Updates',
                label: 'Tell me about new versions',
                help: 'While these pages are open, the browser asks GitHub for the latest release of the cartridge and shows a notice when it is newer than the installed one. Nothing about the store is sent.'
            }
        ],
        required: function (values, errors) {
            if (values.iriosEnabled === true && (!values.iriosJsDomain || !values.iriosStoreId)) {
                errors.push('To enable IRIOS Media, fill in the IRIOS Media domain and the Store ID');
            }
        }
    },
    sponsored: {
        title: 'Sponsored Products',
        node: 'Sponsored',
        intro: 'Sponsored Products in the search results and in the search suggestions (at most one there, at the top).',
        table: 'sponsored',
        fields: [
            { key: 'iriosSponsoredEnabled', kind: 'boolean', label: 'Enable Sponsored Products' },
            { key: 'iriosSponsoredLabel', kind: 'text', max: 40, label: 'Sponsored label', placeholder: 'Sponsored', help: 'Text that tells an ad apart from organic results. Empty: "Sponsored" in the storefront language.' },
            { key: 'iriosKeepSingleResult', kind: 'boolean', label: 'Single-result search', help: 'SFRA already shows the results page, with its ads, when a search has one result. This setting matches the other IRIOS Media integrations, whose platforms open the product instead; in SFRA it has no effect.' }
        ],
        required: function (values, errors, rows) {
            if (values.iriosSponsoredEnabled === true && rows === 0) {
                errors.push('To enable Sponsored Products, add at least one search results position');
            }
        }
    },
    display: {
        title: 'Display (Image and Video)',
        node: 'Display',
        intro: 'IRIOS Media image and video ads in placements of the storefront pages.',
        table: 'display',
        selectors: true,
        fields: [
            { key: 'iriosDisplayEnabled', kind: 'boolean', label: 'Enable Display' },
            { key: 'iriosDisplayInGridAfter', kind: 'int', store: 'number', afterTable: true, min: 1, max: 100, label: 'Grid: after product', placeholder: '6', help: 'For the "Category: in grid" position: the placement goes after this product of the listing, the full width of the grid.' }
        ],
        required: function (values, errors, rows) {
            if (values.iriosDisplayEnabled === true && rows === 0) {
                errors.push('To enable Display, add at least one placement');
            }
        }
    },
    push: {
        title: 'Push Notifications',
        node: 'Push',
        intro: 'Asks shoppers to subscribe to IRIOS Media push notifications, only with consent.',
        fields: [
            { key: 'iriosPushEnabled', kind: 'boolean', label: 'Enable Push Notifications' },
            { key: 'iriosPushAdUnit', kind: 'positiveInt', store: 'string', label: 'Ad unit ID', help: 'ID of the push ad unit in IRIOS Media.' },
            { key: 'iriosPushAuth', kind: 'text', max: 200, label: 'Ad unit auth', help: 'Auth of the push ad unit.' },
            {
                key: 'iriosPushTrigger',
                kind: 'enum',
                label: 'When to ask for permission',
                help: 'The browser permission prompt is shown only with consent.',
                options: [
                    { value: 'after_purchase', label: 'After a purchase (order confirmation page)' },
                    { value: 'after_pages', label: 'After a number of pages of the visit' }
                ]
            },
            { key: 'iriosPushAfterPages', kind: 'int', store: 'number', min: 1, max: 100, label: 'Number of pages', placeholder: '2', help: 'For "After a number of pages".' },
            { key: 'iriosPushRepeatDays', kind: 'int', store: 'number', min: 0, max: 9999, label: 'Ask again after (days)', placeholder: '30', help: 'If the shopper says no (NO in the invitation, or the browser prompt closed without allowing), they are not invited again until these days have passed (0: on every visit). A shopper who leaves without answering is invited again on the next visit.' }
        ],
        required: function (values, errors) {
            if (values.iriosPushEnabled === true && (!values.iriosPushAdUnit || !values.iriosPushAuth)) {
                errors.push('To enable Push Notifications, fill in the Ad unit ID and the Ad unit auth');
            }
        }
    }
};

var ORDER = ['general', 'sponsored', 'display', 'push'];

function text(value) {
    if (value === null || value === undefined) {
        return '';
    }
    // Enum preferences come as dw.value.EnumValue
    if (typeof value === 'object' && 'value' in value) {
        return text(value.value);
    }
    return String(value).trim();
}

/**
 * The section of a page.
 * @param {string} id - general, sponsored, display or push
 * @returns {Object} the section
 */
function get(id) {
    if (!Object.prototype.hasOwnProperty.call(SECTIONS, id)) {
        throw new Error('Unknown IRIOS Media section ' + id);
    }
    return SECTIONS[id];
}

/** The site preferences a page writes (its fields, plus the theme selectors on Display). */
function keys(id) {
    var section = get(id);
    var list = section.fields.map(function (field) { return field.key; });
    if (section.selectors) {
        list.push(SELECTORS_KEY);
    }
    return list;
}

/** Stored theme selectors by name ({} when none), with a warning when the stored value is not a JSON object. */
function storedSelectors(value, warnings) {
    var raw = text(value);
    if (!raw) {
        return {};
    }
    try {
        var given = JSON.parse(raw);
        if (given && typeof given === 'object' && !Array.isArray(given)) {
            var out = {};
            SELECTORS.forEach(function (s) {
                if (typeof given[s.name] === 'string' && given[s.name].trim()) {
                    out[s.name] = given[s.name].trim();
                }
            });
            return out;
        }
    } catch (e) {
        // reported below
    }
    warnings.push('Theme selectors: the stored value is not a JSON object and is shown empty; saving replaces it');
    return {};
}

/**
 * The values of a page as the site has them stored: booleans as booleans, the rest as text.
 * @param {string} id - section
 * @param {function(string): *} preference - the site preference value by key
 * @returns {{values: Object, selectors: Object, warnings: string[]}} values by key
 */
function fromPreferences(id, preference) {
    var section = get(id);
    var values = {};
    var warnings = [];
    section.fields.forEach(function (field) {
        var value = preference(field.key);
        values[field.key] = field.kind === 'boolean'
            ? value === true || (field.defaultOn === true && (value === null || value === undefined))
            : text(value);
    });
    return {
        values: values,
        selectors: section.selectors ? storedSelectors(preference(SELECTORS_KEY), warnings) : {},
        warnings: warnings
    };
}

/**
 * The values of a page from the submitted form. An unchecked checkbox is not submitted: false. A categories field
 * comes as one checkbox per marked category (or as the one-per-line text box when there is no tree): its values,
 * one per line; nothing checked is an empty value.
 * @param {string} id - section
 * @param {function(string): string|null} param - the submitted value of a request parameter, null when absent
 * @param {function(string): string[]} [all] - every submitted value of a request parameter
 * @returns {{values: Object, selectors: Object}} values by key, as typed
 */
function fromRequest(id, param, all) {
    var section = get(id);
    var values = {};
    section.fields.forEach(function (field) {
        if (field.kind === 'categories' && all) {
            values[field.key] = all(field.key).map(text).join('\n').trim();
            return;
        }
        var value = param(field.key);
        values[field.key] = field.kind === 'boolean' ? value === 'true' : text(value);
    });
    var given = {};
    if (section.selectors) {
        SELECTORS.forEach(function (s) {
            var value = text(param('selector_' + s.name));
            if (value) {
                given[s.name] = value;
            }
        });
    }
    return { values: values, selectors: given };
}

function intIn(value, min, max) {
    return /^[0-9]{1,10}$/.test(value) && Number(value) >= min && Number(value) <= max;
}

/**
 * Category IDs of a categories field, each with the path of names of that category in the site catalog (null when
 * it is not there).
 * @param {string} value - the field as typed or stored
 * @param {Object} [catalog] - {categoryPath: function(id): string|null}
 * @returns {Array} [{id, path}]
 */
function categories(value, catalog) {
    return core.sensitiveCategoryIds(value).map(function (id) {
        return { id: id, path: catalog ? catalog.categoryPath(id) : null };
    });
}

/** How much of the site catalog the sensitive categories tree shows: levels below the root, and categories. */
var TREE_LIMITS = { depth: 12, nodes: 5000 };

/** How many marked categories the one-line summary names. */
var SUMMARY_NAMES = 3;

/**
 * The categories below a catalog's root as plain nodes, in catalog order, online and offline ones. Works with
 * dw.catalog.Category (getSubCategories() gives every subcategory, sorted as in the catalog) and stays within
 * TREE_LIMITS, so a catalog with thousands of categories still gives a page of sane size.
 * @param {Object} root - the root category of the site catalog
 * @param {Object} [limits] - {depth, nodes}, TREE_LIMITS by default
 * @returns {{nodes: Array, truncated: boolean}} nodes {id, name, online, children}; truncated when the limits left
 *     categories out
 */
function catalogTree(root, limits) {
    var max = limits || TREE_LIMITS;
    var count = 0;
    var truncated = false;
    function children(category) {
        var list = category && typeof category.getSubCategories === 'function' ? category.getSubCategories() : null;
        return list ? list.toArray() : [];
    }
    function walk(category, depth) {
        var nodes = [];
        children(category).forEach(function (child) {
            if (count >= max.nodes) {
                truncated = true;
                return;
            }
            count += 1;
            var node = {
                id: String(child.ID),
                name: String(child.displayName || child.ID),
                online: child.online === true,
                children: []
            };
            nodes.push(node);
            if (depth + 1 < max.depth) {
                node.children = walk(child, depth + 1);
            } else if (children(child).length) {
                truncated = true;
            }
        });
        return nodes;
    }
    return { nodes: walk(root, 0), truncated: truncated };
}

/** The one-line summary of the marked categories: how many, and the first ones by path. */
function treeSummary(labels) {
    if (!labels.length) {
        return 'No sensitive categories';
    }
    return labels.length + (labels.length === 1 ? ' category' : ' categories') + ' marked: '
        + labels.slice(0, SUMMARY_NAMES).join(', ') + (labels.length > SUMMARY_NAMES ? '…' : '');
}

/**
 * The checkbox tree of a categories field, flattened in document order for the template (which cannot recurse):
 * each row is one category with its depth; a row with children opens their list, and `closers` says how many lists
 * end after it. A category is `checked` when it is marked (`own`) or below a marked one (`included`, shown disabled,
 * as the storefront treats it). A branch starts `expanded` when a category below it is marked.
 * Marked IDs that the tree does not show are listed apart: `extra` when the catalog has them (beyond the limits of
 * the tree, or the root), `missing` when it does not (an old value), so saving never drops them by surprise.
 * @param {string} value - the field as typed or stored
 * @param {Object} catalog - {categoryPath: function(id): string|null, tree: function(): {nodes, truncated}|null}
 * @returns {Object|null} {rows, extra, missing, truncated, limits, count, summary}, or null without a site catalog tree
 */
function categoryTree(value, catalog) {
    var tree = catalog && typeof catalog.tree === 'function' ? catalog.tree() : null;
    if (!tree) {
        return null;
    }
    var marked = core.sensitiveCategoryIds(value);
    var isMarked = {};
    marked.forEach(function (id) { isMarked[id] = true; });
    var rows = [];
    var shown = {};
    function walk(nodes, depth, names, covered) {
        var containsMarked = false;
        nodes.forEach(function (node) {
            var path = names.concat([node.name]);
            var own = isMarked[node.id] === true;
            var row = {
                id: node.id,
                name: node.name,
                path: path.join(' > '),
                online: node.online,
                depth: depth,
                own: own,
                included: covered,
                checked: own || covered,
                hasChildren: node.children.length > 0,
                expanded: false,
                index: rows.length,
                closers: []
            };
            rows.push(row);
            shown[node.id] = row;
            if (row.hasChildren) {
                row.expanded = walk(node.children, depth + 1, path, covered || own);
                rows[rows.length - 1].closers.push(true);
            }
            containsMarked = containsMarked || own || row.expanded;
        });
        return containsMarked;
    }
    walk(tree.nodes, 0, [], false);
    var extra = [];
    var missing = [];
    marked.forEach(function (id) {
        if (shown[id]) {
            return;
        }
        var path = catalog.categoryPath(id);
        if (path) {
            extra.push({ id: id, path: path });
        } else {
            missing.push({ id: id });
        }
    });
    return {
        rows: rows,
        extra: extra,
        missing: missing,
        truncated: tree.truncated === true,
        limits: TREE_LIMITS,
        count: marked.length,
        summary: treeSummary(marked.map(function (id) {
            if (shown[id]) {
                return shown[id].path;
            }
            var known = extra.filter(function (e) { return e.id === id; })[0];
            return known ? known.path : id;
        }))
    };
}

/** The value to store for one field, or an error. Empty fields store null (the storefront uses its default). */
function check(field, value, errors, catalog) {
    if (field.kind === 'boolean') {
        return value === true;
    }
    if (value === '') {
        return null;
    }
    if (field.kind === 'enum') {
        var known = field.options.some(function (o) { return o.value === value; });
        if (!known) {
            errors.push(field.label + ': unknown value "' + value + '"');
        }
        return value;
    }
    if (field.kind === 'domain') {
        var domain = core.normalizeDomain(value);
        if (!domain) {
            errors.push(field.label + ': "' + value + '" is not a domain (e.g. yourstore.iriosmedia.online)');
        }
        return domain;
    }
    if (field.kind === 'positiveInt') {
        if (!/^[1-9][0-9]{0,9}$/.test(value)) {
            errors.push(field.label + ': "' + value + '" is not a positive number');
        }
        return value;
    }
    if (field.kind === 'int') {
        if (!intIn(value, field.min, field.max)) {
            errors.push(field.label + ': a number from ' + field.min + ' to ' + field.max);
        }
        return field.store === 'number' ? Number(value) : value;
    }
    if (field.kind === 'categories') {
        var list = categories(value, catalog);
        list.forEach(function (c) {
            if (!c.path) {
                errors.push(field.label + ': there is no category "' + c.id + '" in the site catalog');
            }
        });
        var stored = list.map(function (c) { return c.id; }).join('\n');
        if (stored.length > MAX_TEXT) {
            errors.push(field.label + ': at most ' + MAX_TEXT + ' characters');
        }
        return stored || null;
    }
    if (value.length > field.max) {
        errors.push(field.label + ': at most ' + field.max + ' characters');
    }
    return value;
}

/**
 * Validates a page. With any error nothing is saved.
 * @param {string} id - section
 * @param {{values: Object, selectors: Object}} form - fromRequest
 * @param {number} rows - valid rows of the page's table (Sponsored Products positions, Display placements)
 * @param {Object} [catalog] - {categoryPath: function(id): string|null}, the site catalog for categories fields
 * @returns {{errors: string[], preferences: Object}} the site preferences to store by key when there are no errors
 */
function validate(id, form, rows, catalog) {
    var section = get(id);
    var errors = [];
    var preferences = {};
    section.fields.forEach(function (field) {
        preferences[field.key] = check(field, form.values[field.key], errors, catalog);
    });
    section.required(preferences, errors, rows);
    if (section.selectors) {
        var given = {};
        SELECTORS.forEach(function (s) {
            var value = form.selectors[s.name];
            if (!value) {
                return;
            }
            if (value.length > MAX_SELECTOR || /[\r\n<>{}]/.test(value)) {
                errors.push('Theme selectors: "' + s.label + '" is not a CSS selector');
            } else {
                given[s.name] = value;
            }
        });
        preferences[SELECTORS_KEY] = Object.keys(given).length ? JSON.stringify(given) : null;
    }
    return { errors: errors, preferences: preferences };
}

/**
 * What the page template shows: each field with its value (the ones before the page's table, and the ones after it),
 * and the theme selectors with the SFRA default each one keeps when it is empty. A categories field has the checkbox
 * tree of the site catalog (categoryTree), and lists each ID with its path for when there is no tree.
 * @param {string} id - section
 * @param {{values: Object, selectors: Object}} form - fromPreferences or fromRequest
 * @param {Object} [catalog] - {categoryPath: function(id): string|null, tree: function(): Object|null}
 * @returns {{fields: Array, fieldsAfterTable: Array, selectors: Array}} for the template
 */
function view(id, form, catalog) {
    var section = get(id);
    var fields = section.fields.map(function (field) {
            return {
                key: field.key,
                kind: field.kind,
                label: field.label,
                help: field.help || '',
                placeholder: field.placeholder || '',
                options: field.options || [],
                min: field.min,
                max: field.max,
                value: form.values[field.key],
                group: field.group || '',
                categories: field.kind === 'categories' ? categories(form.values[field.key], catalog) : [],
                tree: field.kind === 'categories' ? categoryTree(form.values[field.key], catalog) : null,
                afterTable: field.afterTable === true
            };
        });
    return {
        fields: fields.filter(function (f) { return !f.afterTable; }),
        fieldsAfterTable: fields.filter(function (f) { return f.afterTable; }),
        selectors: section.selectors ? SELECTORS.map(function (s) {
            return {
                name: s.name,
                label: s.label,
                help: s.help,
                value: form.selectors[s.name] || '',
                placeholder: selectors.DEFAULTS[s.name]
            };
        }) : []
    };
}

/** The tabs of every page, in menu order. */
function tabs() {
    return ORDER.map(function (id) {
        return { id: id, title: SECTIONS[id].title, node: SECTIONS[id].node };
    });
}

module.exports = {
    SECTIONS: SECTIONS,
    SELECTORS: SELECTORS,
    TREE_LIMITS: TREE_LIMITS,
    catalogTree: catalogTree,
    categoryTree: categoryTree,
    get: get,
    keys: keys,
    fromPreferences: fromPreferences,
    fromRequest: fromRequest,
    validate: validate,
    view: view,
    tabs: tabs
};
