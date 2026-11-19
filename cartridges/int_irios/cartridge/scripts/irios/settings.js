'use strict';

/**
 * IRIOS Media settings of the current site (site preferences of the "IRIOS Media" group, see metadata/), validated
 * by settingsCore. Invalid values are logged once per request and their block is turned off.
 */

var Site = require('dw/system/Site');
var Logger = require('dw/system/Logger');
var core = require('*/cartridge/scripts/irios/settingsCore');

var KEYS = [
    'iriosEnabled', 'iriosJsDomain', 'iriosStoreId', 'iriosConsentMode',
    'iriosSponsoredEnabled', 'iriosSponsoredSlots', 'iriosSponsoredLabel', 'iriosKeepSingleResult',
    'iriosDisplayEnabled', 'iriosDisplay', 'iriosDisplayInGridAfter', 'iriosSelectors',
    'iriosPushEnabled', 'iriosPushAdUnit', 'iriosPushAuth', 'iriosPushTrigger', 'iriosPushAfterPages', 'iriosPushRepeatDays',
    'iriosSensitiveCategories', 'iriosSensitiveSearch'
];

var cached = null;

/**
 * @returns {Object} validated settings (settingsCore.build)
 */
function load() {
    if (cached) {
        return cached;
    }
    var site = Site.getCurrent();
    var raw = {};
    KEYS.forEach(function (key) {
        var value = site.getCustomPreferenceValue(key);
        // Enum preferences come as dw.value.EnumValue
        raw[key] = value && typeof value === 'object' && 'value' in value ? value.value : value;
    });
    cached = core.build(raw);
    if (cached.errors.length) {
        Logger.getLogger('irios', 'irios').warn('IRIOS Media settings: {0}', cached.errors.join('; '));
    }
    return cached;
}

module.exports = { load: load };
