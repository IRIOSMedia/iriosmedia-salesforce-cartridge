'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');
var consent = helpers.load('scripts/irios/consent', {
    '*/cartridge/scripts/irios/cookies': helpers.load('scripts/irios/cookies')
});
var identity = helpers.load('scripts/irios/identity');

function req(options) {
    var cache = { consent: options.sfra };
    helpers.requestCookies(options.cookie === undefined ? {} : { other: 'x', irios_consent: options.cookie });
    return { session: { privacyCache: { get: function (key) { return cache[key]; } } } };
}

describe('consent', function () {
    it('sfra: only an explicit yes in the tracking consent', function () {
        expect(consent.granted(req({ sfra: true }), { consentMode: 'sfra' })).to.equal(true);
        expect(consent.granted(req({ sfra: false }), { consentMode: 'sfra' })).to.equal(false);
        expect(consent.granted(req({}), { consentMode: 'sfra' })).to.equal(false);
    });

    it('external: the irios_consent cookie set by window.IriosSfcc.setConsent()', function () {
        expect(consent.granted(req({ cookie: '1' }), { consentMode: 'external' })).to.equal(true);
        expect(consent.granted(req({ cookie: '0' }), { consentMode: 'external' })).to.equal(false);
        expect(consent.granted(req({ sfra: true }), { consentMode: 'external' })).to.equal(false);
    });

    it('google_consent_mode: the irios_consent cookie the storefront JS stores from Google Consent Mode', function () {
        expect(consent.granted(req({ cookie: '1' }), { consentMode: 'google_consent_mode' })).to.equal(true);
        expect(consent.granted(req({ cookie: '0' }), { consentMode: 'google_consent_mode' })).to.equal(false);
        expect(consent.granted(req({ sfra: true }), { consentMode: 'google_consent_mode' })).to.equal(false);
    });

    it('always: everybody', function () {
        expect(consent.granted(req({}), { consentMode: 'always' })).to.equal(true);
    });
});

describe('identity', function () {
    var hash = function (s) { return 'h(' + s + ')'; };

    it('logged-in shopper: CRM and the hash of the normalised email', function () {
        var customer = { authenticated: true, profile: { customerNo: '00012', email: ' Ana@Example.COM ' } };
        expect(identity.uids(customer, hash)).to.deep.equal([
            { namespace: 'CRM', uid: '00012' },
            { namespace: 'EMAIL_SHA_256', uid: 'h(ana@example.com)' }
        ]);
    });

    it('phone only in international format (E.164), hashed', function () {
        expect(identity.e164('+34 600 11 22 33')).to.equal('+34600112233');
        expect(identity.e164('0034 600112233')).to.equal('+34600112233');
        expect(identity.e164('600 11 22 33')).to.equal(null);
        var customer = { authenticated: true, profile: { customerNo: '1', phoneHome: '+34600112233' } };
        expect(identity.uids(customer, hash)[1]).to.deep.equal({ namespace: 'PHONE_SHA_256', uid: 'h(+34600112233)' });
    });

    it('browser id from irs1P: uuid lowercased, without prefix; anything else is ignored', function () {
        expect(identity.browserUid('fc:0F8FAD5B-D9CB-469F-A165-70867728950E')).to.equal('0f8fad5b-d9cb-469f-a165-70867728950e');
        expect(identity.browserUid('0f8fad5b-d9cb-469f-a165-70867728950e')).to.equal(null);
        expect(identity.browserUid(null)).to.equal(null);
    });

    it('an email without "@" is not hashed, the same rule as the feed', function () {
        ['not-an-email', '@example.com', '  '].forEach(function (email) {
            var customer = { authenticated: true, profile: { customerNo: '00012', email: email } };
            expect(identity.uids(customer, hash)).to.deep.equal([{ namespace: 'CRM', uid: '00012' }]);
            expect(identity.hashedUids('00012', email, null, null, hash).emailSha256).to.equal(null);
        });
        expect(identity.cleanEmail(' Ana@Example.COM ')).to.equal('ana@example.com');
    });

    it('guests have no uids', function () {
        expect(identity.uids({ authenticated: false, profile: null }, hash)).to.deep.equal([]);
        expect(identity.uids(null, hash)).to.deep.equal([]);
    });
});
