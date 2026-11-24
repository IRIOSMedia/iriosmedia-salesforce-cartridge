'use strict';

/**
 * Loads cartridge modules outside Salesforce: `*\/cartridge/...` and `dw/...` requires are resolved with proxyquire
 * to the cartridge files and to the stubs given by each test.
 */

var path = require('path');
var proxyquire = require('proxyquire').noCallThru().noPreserveCache();

var CARTRIDGE = path.join(__dirname, '../../cartridges/int_irios/cartridge');
var BM_CARTRIDGE = path.join(__dirname, '../../cartridges/bm_irios/cartridge');

function cartridgePath(module) {
    return path.join(CARTRIDGE, module.replace(/^\*\/cartridge\//, ''));
}

/**
 * @param {string} module - e.g. 'scripts/irios/settingsCore'
 * @param {Object} [stubs] - {'dw/system/Site': {...}, '*\/cartridge/scripts/irios/settings': {...}}
 * @returns {*} module exports
 */
function load(module, stubs) {
    var resolved = {};
    Object.keys(stubs || {}).forEach(function (key) {
        resolved[key] = stubs[key];
    });
    return proxyquire(path.join(CARTRIDGE, module), resolved);
}

/**
 * A module of the Business Manager cartridge (bm_irios). Its `*\/cartridge/...` requires resolve along the Business
 * Manager cartridge path bm_irios:int_irios, so int_irios modules (settingsCore) are passed in as stubs.
 * @param {string} module - e.g. 'scripts/irios/placements'
 * @param {Object} [stubs] - like load()
 * @returns {*} module exports
 */
function loadBm(module, stubs) {
    return proxyquire(path.join(BM_CARTRIDGE, module), Object.assign({}, stubs || {}));
}

/**
 * The global B2C Commerce `request` (dw.system.Request) with these cookies: httpCookies as a dw.web.Cookies list
 * (cookieCount and access by index). SFRA's own req object has no cookies.
 * @param {Object} values - {name: value}
 */
function requestCookies(values) {
    var list = { cookieCount: 0 };
    Object.keys(values || {}).forEach(function (name) {
        list[list.cookieCount] = { name: name, value: values[name] };
        list.cookieCount += 1;
    });
    global.request = { httpCookies: list };
}

/** Minimal SFRA `server` that records the appended routes. */
function fakeServer() {
    var routes = {};
    return {
        routes: routes,
        extend: function () {},
        append: function (name, fn) { routes[name] = fn; },
        prepend: function (name, fn) { routes['before:' + name] = fn; },
        get: function (name, fn) { routes[name] = fn; },
        post: function (name, fn) { routes[name] = fn; routes['method:' + name] = 'POST'; },
        exports: function () { return { routes: routes }; }
    };
}

/** SFRA response that keeps view data, JSON, rendered template, printed text, content type, headers and status. */
function fakeResponse(viewData) {
    var data = viewData || {};
    return {
        status: 200,
        body: null,
        template: null,
        printed: '',
        headers: {},
        contentType: null,
        render: function (template, model) { this.template = template; this.model = model; },
        print: function (text) { this.printed += text; },
        setHttpHeader: function (name, value) { this.headers[name] = value; },
        setContentType: function (type) { this.contentType = type; },
        getViewData: function () { return data; },
        setViewData: function (more) { Object.keys(more).forEach(function (k) { data[k] = more[k]; }); },
        viewData: data,
        json: function (body) { this.body = body; },
        setStatusCode: function (code) { this.status = code; }
    };
}

module.exports = {
    requestCookies: requestCookies, load: load, loadBm: loadBm, cartridgePath: cartridgePath, fakeServer: fakeServer, fakeResponse: fakeResponse };
