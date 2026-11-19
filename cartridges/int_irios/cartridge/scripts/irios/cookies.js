'use strict';

/**
 * Value of a request cookie. SFRA's request object (req) does not expose the cookies: they are read from the B2C
 * Commerce request (the global `request`, dw.system.Request), whose httpCookies is a dw.web.Cookies list.
 * @param {string} name - cookie name
 * @returns {string|null} its value, or null if the request has no such cookie
 */
function value(name) {
    var cookies = typeof request !== 'undefined' && request ? request.httpCookies : null; // eslint-disable-line no-undef
    if (!cookies) {
        return null;
    }
    var count = Number(cookies.cookieCount);
    for (var i = 0; i < (isNaN(count) ? 0 : count); i += 1) {
        var cookie = cookies[i];
        if (cookie && cookie.name === name) {
            return cookie.value === null || cookie.value === undefined ? null : String(cookie.value);
        }
    }
    return null;
}

module.exports = { value: value };
