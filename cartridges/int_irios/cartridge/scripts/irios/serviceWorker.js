'use strict';

/**
 * Service worker of the IRIOS Media push notifications, served by Irios-ServiceWorker.
 *
 * It only shows the notifications IRIOS sends and opens their link when tapped: it caches nothing, intercepts no
 * request of the storefront and loads no third-party code.
 *
 * A service worker only controls the pages below the directory of its URL. B2C Commerce does not allow the
 * `Service-Worker-Allowed` header that would widen it, serves static files from /on/demandware.static/… and answers
 * static mappings with a redirect (browsers refuse a redirected service worker). So the controller is given a pipeline
 * alias (`irios-sw`): its URL is then /s/<SiteID>/irios-sw (or /irios-sw with a hostname alias), with no redirect, and
 * its directory holds the storefront pages.
 */

var SOURCE = [
    '"use strict";',
    '',
    'var VERSION = "1";',
    'var TITLE = {{TITLE}};',
    '',
    '/** The image with the version, so the browser does not reuse an old one from its cache. */',
    'function withVersion(url) {',
    '    if (typeof url !== "string" || url === "") { return undefined; }',
    '    return url + (url.indexOf("?") === -1 ? "?" : "&") + "v=" + VERSION;',
    '}',
    '',
    'self.addEventListener("install", function () { self.skipWaiting(); });',
    'self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });',
    '',
    'self.addEventListener("push", function (event) {',
    '    var data = {};',
    '    try {',
    '        data = (event.data ? event.data.json() : {}) || {};',
    '    } catch (e) {',
    '        return;',
    '    }',
    '    // IRIOS format (tit, bdy, img, icn, bdg, tag, ntf) and the classic one (title, body, image, icon)',
    '    var waiting = [];',
    '    if (typeof data.ntf === "string" && data.ntf.indexOf("https://") === 0) {',
    '        // Tells IRIOS that the notification was shown',
    '        waiting.push(fetch(data.ntf, { cache: "no-store", credentials: "omit" }).catch(function () {}));',
    '    }',
    '    waiting.push(self.registration.showNotification(data.tit || data.title || TITLE, {',
    '        body: data.bdy || data.body || "",',
    '        image: withVersion(data.img || data.image),',
    '        icon: withVersion(data.icn || data.icon),',
    '        badge: withVersion(data.bdg),',
    '        tag: String(data.tag || "irios"),',
    '        renotify: true,',
    '        requireInteraction: true,',
    '        data: { url: data.url }',
    '    }));',
    '    event.waitUntil(Promise.all(waiting));',
    '});',
    '',
    'self.addEventListener("notificationclick", function (event) {',
    '    event.notification.close();',
    '    var url = event.notification.data && event.notification.data.url;',
    '    // Only https links (the IRIOS one records the click and goes to the product or to the brand)',
    '    if (typeof url !== "string" || url.indexOf("https://") !== 0) { return; }',
    '    event.waitUntil(self.clients.openWindow(url).then(function (win) { return win ? win.focus() : null; }));',
    '});',
    ''
].join('\n');

/**
 * @param {string} storeName - title of a notification that arrives without its own
 * @returns {string} the service worker's JavaScript
 */
function source(storeName) {
    // A JSON string is a JavaScript string literal; < and the line separators are escaped too, so nothing closes it
    var title = JSON.stringify(String(storeName || 'Store'))
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    return SOURCE.replace('{{TITLE}}', function () { return title; });
}

module.exports = { source: source };
