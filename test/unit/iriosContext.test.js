'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * Irios-Context: the only endpoint that answers with something about the shopper. SFRA caches whole pages, so
 * consent and the uids of the logged-in shopper cannot travel in the HTML and are asked for here instead.
 */

var crypto = require('crypto');
var identity = helpers.load('scripts/irios/identity');

/**
 * The cartridge hashes with dw/crypto, which only exists inside B2C Commerce; outside it, the same algorithm from
 * Node. identity.uids takes the function so that it can be tested, and consentAndIdentity.test.js is the one that
 * pins how it normalises before hashing.
 */
function sha256Hex(text) {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Mounts the controller with the given settings and returns its Context route. */
function context(settings) {
    var server = helpers.fakeServer();
    helpers.load('controllers/Irios', {
        server: server,
        '*/cartridge/scripts/irios/settings': { load: function () { return settings; } },
        '*/cartridge/scripts/irios/consent': helpers.load('scripts/irios/consent', {
            '*/cartridge/scripts/irios/cookies': helpers.load('scripts/irios/cookies')
        }),
        '*/cartridge/scripts/irios/identity': {
            uids: function (customer) { return identity.uids(customer, sha256Hex); }
        }
    });
    return server.routes.Context;
}

/** Runs the route and gives back the response, as the storefront JS would see it. */
function answer(settings, req) {
    var res = helpers.fakeResponse();
    var called = false;
    context(settings)(req || {}, res, function () { called = true; });
    expect(called).to.equal(true);
    return res;
}

var CONFIGURED = { configured: true, consentMode: 'always' };

var SHOPPER = {
    authenticated: true,
    profile: { customerNo: '00123', email: 'Ana@Example.com', phoneMobile: '+34 600 11 22 33' }
};

describe('Irios-Context', function () {
    it('is not there while the cartridge is not configured', function () {
        var res = answer({ configured: false });

        expect(res.status).to.equal(404);
        expect(res.body).to.deep.equal({});
    });

    it('without consent it says so and sends no identifier', function () {
        var res = answer({ configured: true, consentMode: 'sfra' }, { session: { privacyCache: { get: function () { return false; } } } });

        expect(res.body).to.deep.equal({ consent: false, uids: [] });
    });

    it('with consent and nobody logged in there is consent but no identifier', function () {
        var res = answer(CONFIGURED, { currentCustomer: { raw: { authenticated: false } } });

        expect(res.body).to.deep.equal({ consent: true, uids: [] });
    });

    it('with consent and a logged-in shopper it sends the customer number and the hashed email and phone', function () {
        var res = answer(CONFIGURED, { currentCustomer: { raw: SHOPPER } });

        expect(res.body.consent).to.equal(true);
        var namespaces = res.body.uids.map(function (uid) { return uid.namespace; });
        expect(namespaces).to.deep.equal(['CRM', 'EMAIL_SHA_256', 'PHONE_SHA_256']);
    });

    it('never sends the email or the phone in the clear', function () {
        var res = answer(CONFIGURED, { currentCustomer: { raw: SHOPPER } });

        var sent = JSON.stringify(res.body);
        expect(sent).to.not.contain('Ana@Example.com');
        expect(sent).to.not.contain('ana@example.com');
        expect(sent).to.not.contain('600');
    });

    it('the email is hashed the same as in the browser, lowercased and trimmed', function () {
        var res = answer(CONFIGURED, { currentCustomer: { raw: SHOPPER } });

        var email = res.body.uids.filter(function (uid) { return uid.namespace === 'EMAIL_SHA_256'; })[0];
        // SHA-256 of "ana@example.com"
        expect(email.uid).to.equal('8e43ca37701228e74983efdbd0cff5c16b3b1e5d4e29a7c05626d4d25a018e11');
    });

    it('a shopper the request does not carry is answered without identifiers instead of failing', function () {
        var res = answer(CONFIGURED, {});

        expect(res.body).to.deep.equal({ consent: true, uids: [] });
    });
});
