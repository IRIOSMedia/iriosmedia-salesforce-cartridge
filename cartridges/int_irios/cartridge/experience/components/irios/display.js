'use strict';

/**
 * Page Designer component "IRIOS Display": an empty Display slot that the storefront JS fills with the ad of its tag.
 * The merchant only chooses the tag (and, on a page the cartridge does not classify, the IRIOS page type).
 */

var Template = require('dw/util/Template');
var HashMap = require('dw/util/HashMap');
var settings = require('*/cartridge/scripts/irios/settings');

/**
 * @param {dw.experience.ComponentScriptContext} context - component context
 * @returns {string} the rendered slot, or nothing if the tag is not a configured placement
 */
module.exports.render = function (context) {
    var content = context.content;
    var config = settings.load();
    var tag = String(content.tag || '').toLowerCase();
    var known = config.configured && config.display.some(function (placement) {
        return placement.tag === tag;
    });
    if (!known) {
        return '';
    }
    var model = new HashMap();
    model.put('iriosTag', tag);
    model.put('iriosPageType', content.pageType || '');
    return new Template('irios/display').render(model).text;
};
