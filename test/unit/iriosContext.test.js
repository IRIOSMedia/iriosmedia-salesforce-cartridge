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
/** What the controller asked the revocation module to do, instead of writing to B2C Commerce. */
var recorded = { yes: [], revoked: [] };
var revocationStub = {
    rememberYes: function (profile) { recorded.yes.push(profile.customerNo); },
    revoke: function (browserId, profile) {
        recorded.revoked.push({ browserId: browserId, customerNo: profile ? profile.customerNo : null });
    }
};

/** Mounts the controller with the given settings and returns its routes. */
function routes(settings, revocation) {
    var server = helpers.fakeServer();
    var cookies = helpers.load('scripts/irios/cookies');
    helpers.load('controllers/Irios', {
        server: server,
        '*/cartridge/scripts/irios/settings': { load: function () { return settings; } },
        '*/cartridge/scripts/irios/consent': helpers.load('scripts/irios/consent', {
            '*/cartridge/scripts/irios/cookies': cookies
        }),
        '*/cartridge/scripts/irios/identity': {
            uids: function (customer) { return identity.uids(customer, sha256Hex); },
            browserUid: identity.browserUid
        },
        '*/cartridge/scripts/irios/cookies': cookies,
        '*/cartridge/scripts/irios/revocation': revocation || revocationStub,
        'dw/system/Logger': { getLogger: function () { return { error: function () {} }; } }
    });
    return server.routes;
}

function context(settings) {
    return routes(settings).Context;
}

function reset() {
    recorded.yes = [];
    recorded.revoked = [];
    helpers.requestCookies({});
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
    beforeEach(reset);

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

    it('a logged-in customer whose consent is granted has yes as their latest answer', function () {
        answer(CONFIGURED, { currentCustomer: { raw: SHOPPER } });

        expect(recorded.yes).to.deep.equal(['00123']);
    });

    it('without consent, or with nobody logged in, the profile is not touched', function () {
        answer({ configured: true, consentMode: 'sfra' }, {
            currentCustomer: { raw: SHOPPER }, session: { privacyCache: { get: function () { return false; } } }
        });
        answer(CONFIGURED, { currentCustomer: { raw: { authenticated: false, profile: SHOPPER.profile } } });

        expect(recorded.yes).to.deep.equal([]);
    });

    it('a profile that cannot be written does not stop the answer', function () {
        var failing = { rememberYes: function () { throw new Error('no transaction'); }, revoke: function () {} };
        var res = helpers.fakeResponse();
        routes(CONFIGURED, failing).Context({ currentCustomer: { raw: SHOPPER } }, res, function () {});

        expect(res.body.consent).to.equal(true);
        expect(res.body.uids).to.have.length(3);
    });
});

describe('Irios-Revoke', function () {
    beforeEach(reset);

    var BROWSER = '0f8fad5b-d9cb-469f-a165-70867728950e';
    var WITHDRAWN = { configured: true, consentMode: 'external' };

    /** Posts to Irios-Revoke with these cookies and this request. */
    function revoke(settings, cookies, req) {
        helpers.requestCookies(cookies || {});
        var res = helpers.fakeResponse();
        var called = false;
        routes(settings)['Revoke'](req || {}, res, function () { called = true; });
        expect(called).to.equal(true);
        return res;
    }

    it('is a POST', function () {
        expect(routes(WITHDRAWN)['method:Revoke']).to.equal('POST');
    });

    it('records the withdrawal of the browser of its own irs1P cookie', function () {
        var res = revoke(WITHDRAWN, { irios_consent: '0', irs1P: 'fc:' + BROWSER.toUpperCase() });

        expect(res.status).to.equal(200);
        expect(res.body).to.deep.equal({ revoked: true });
        expect(recorded.revoked).to.deep.equal([{ browserId: BROWSER, customerNo: null }]);
    });

    it('and of the logged-in customer', function () {
        revoke(WITHDRAWN, { irios_consent: '0', irs1P: 'fc:' + BROWSER }, { currentCustomer: { raw: SHOPPER } });

        expect(recorded.revoked).to.deep.equal([{ browserId: BROWSER, customerNo: '00123' }]);
    });

    it('takes the browser id only from the cookie, never from the body or the query string', function () {
        var other = '11111111-2222-4333-8444-555555555555';
        var res = revoke(WITHDRAWN, { irios_consent: '0' }, {
            form: { browserId: other, irs1P: 'fc:' + other }, querystring: { browserId: other }, body: '{"browserId":"' + other + '"}'
        });

        expect(res.status).to.equal(400);
        expect(recorded.revoked).to.deep.equal([]);
    });

    it('a cookie that is not a UUID is not recorded', function () {
        var res = revoke(WITHDRAWN, { irios_consent: '0', irs1P: 'fc:<script>' });

        expect(res.status).to.equal(400);
        expect(recorded.revoked).to.deep.equal([]);
    });

    it('a logged-in customer is recorded even when the browser has no IRIOS cookie', function () {
        revoke(WITHDRAWN, { irios_consent: '0' }, { currentCustomer: { raw: SHOPPER } });

        expect(recorded.revoked).to.deep.equal([{ browserId: null, customerNo: '00123' }]);
    });

    it('records nothing while the consent is still granted', function () {
        var res = revoke(WITHDRAWN, { irios_consent: '1', irs1P: 'fc:' + BROWSER });

        expect(res.status).to.equal(409);
        expect(recorded.revoked).to.deep.equal([]);
        expect(revoke(CONFIGURED, { irs1P: 'fc:' + BROWSER }).status).to.equal(409); // "always": nothing to withdraw
    });

    it('is not there while the cartridge is not configured', function () {
        expect(revoke({ configured: false }, { irs1P: 'fc:' + BROWSER }).status).to.equal(404);
        expect(recorded.revoked).to.deep.equal([]);
    });
});
