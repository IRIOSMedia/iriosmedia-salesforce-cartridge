'use strict';

var expect = require('chai').expect;
var crypto = require('crypto');
var helpers = require('./helpers');

/**
 * Consent withdrawals: what is kept in B2C Commerce so the sync service can erase the shopper in IRIOS Media, and the
 * Custom API endpoint it reads them from. Only hashed identifiers are ever stored.
 */

function sha256Hex(text) {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

var BROWSER = '0f8fad5b-d9cb-469f-a165-70867728950e';
var identity = helpers.load('scripts/irios/identity');
var feed = helpers.load('scripts/irios/feed', { '*/cartridge/scripts/irios/identity': identity });

/** dw.object.CustomObjectMgr over a plain map, and the transactions that wrote to it. */
function store() {
    var objects = {};
    var db = {
        objects: objects,
        transactions: 0,
        CustomObjectMgr: {
            getCustomObject: function (type, id) { return objects[type + '/' + id] || null; },
            createCustomObject: function (type, id) {
                if (objects[type + '/' + id]) {
                    throw new Error('duplicate key ' + id);
                }
                objects[type + '/' + id] = { type: type, custom: { ID: id } };
                return objects[type + '/' + id];
            }
        },
        Transaction: { wrap: function (fn) { db.transactions += 1; fn(); } }
    };
    return db;
}

function revocation(db) {
    return helpers.load('scripts/irios/revocation', {
        'dw/object/CustomObjectMgr': db.CustomObjectMgr,
        'dw/system/Transaction': db.Transaction,
        '*/cartridge/scripts/irios/feed': feed,
        '*/cartridge/scripts/irios/identity': identity
    });
}

function profile(consent) {
    return {
        customerNo: '00123',
        email: ' Ana@Example.com ',
        phoneMobile: '+34 600 11 22 33',
        custom: { iriosConsent: consent }
    };
}

describe('consent withdrawals', function () {
    it('records the browser and the logged-in customer, with the identifiers hashed and nothing in clear', function () {
        var db = store();
        var customer = profile(true);

        var result = revocation(db).revoke(BROWSER, customer, sha256Hex);

        expect(result).to.deep.equal({ browser: true, customer: true });
        var browser = db.objects['IriosRevocation/browser-' + BROWSER].custom;
        expect(browser.browserId).to.equal(BROWSER);
        expect(browser.crm).to.equal(null);
        expect(browser.revokedAt).to.be.instanceOf(Date);
        var record = db.objects['IriosRevocation/customer-00123'].custom;
        expect(record.crm).to.equal('00123');
        expect(record.emailSha256).to.equal(sha256Hex('ana@example.com'));
        expect(record.phoneSha256).to.equal(sha256Hex('+34600112233'));
        expect(JSON.stringify(db.objects)).to.not.contain('example.com');
        expect(JSON.stringify(db.objects)).to.not.contain('600 11');
        // The customer's latest answer is now no
        expect(customer.custom.iriosConsent).to.equal(false);
        expect(db.transactions).to.equal(1);
    });

    it('the same browser withdrawing twice is recorded once', function () {
        var db = store();
        var revocations = revocation(db);
        revocations.revoke(BROWSER, null, sha256Hex);
        var first = db.objects['IriosRevocation/browser-' + BROWSER].custom.revokedAt;

        var again = revocations.revoke(BROWSER, null, sha256Hex);

        expect(again.browser).to.equal(false);
        expect(Object.keys(db.objects)).to.have.length(1);
        expect(db.objects['IriosRevocation/browser-' + BROWSER].custom.revokedAt).to.equal(first);
    });

    it('a customer withdrawing again without a new yes in between changes nothing', function () {
        var db = store();
        var revocations = revocation(db);
        var customer = profile(true);
        revocations.revoke(null, customer, sha256Hex);

        expect(revocations.revoke(null, customer, sha256Hex).customer).to.equal(false);
        expect(Object.keys(db.objects)).to.deep.equal(['IriosRevocation/customer-00123']);
    });

    it('a withdrawal repeated from another tab without the browser id is not recorded again, even once the record is gone', function () {
        var db = store();
        var revocations = revocation(db);
        var customer = profile(true);
        revocations.revoke(BROWSER, customer, sha256Hex);
        delete db.objects['IriosRevocation/customer-00123']; // 90 days later

        // Another tab that still had the old consent learns of the no: the first one already cleared irs1P
        expect(revocations.revoke(null, customer, sha256Hex)).to.deep.equal({ browser: false, customer: false });
        expect(Object.keys(db.objects)).to.deep.equal(['IriosRevocation/browser-' + BROWSER]);
        expect(customer.custom.iriosConsent).to.equal(false);
    });

    it('a customer with no answer yet who withdraws is still recorded', function () {
        var db = store();

        expect(revocation(db).revoke(null, profile(null), sha256Hex).customer).to.equal(true);
    });

    it('a customer who said yes again and withdraws again is given to the sync service again', function () {
        var db = store();
        var revocations = revocation(db);
        var customer = profile(true);
        revocations.revoke(null, customer, sha256Hex);
        db.objects['IriosRevocation/customer-00123'].custom.revokedAt = new Date('2026-01-01T00:00:00Z');
        customer.custom.iriosConsent = true; // yes again, e.g. at checkout

        expect(revocations.revoke(null, customer, sha256Hex).customer).to.equal(true);
        expect(Object.keys(db.objects)).to.have.length(1);
        expect(db.objects['IriosRevocation/customer-00123'].custom.revokedAt.getTime())
            .to.be.greaterThan(new Date('2026-01-01T00:00:00Z').getTime());
        expect(customer.custom.iriosConsent).to.equal(false);
    });

    it('a customer whose consent is known as granted has yes as their latest answer, written only when it changes', function () {
        var db = store();
        var revocations = revocation(db);
        var customer = profile(false);

        expect(revocations.rememberYes(customer)).to.equal(true);
        expect(customer.custom.iriosConsent).to.equal(true);
        expect(revocations.rememberYes(customer)).to.equal(false);
        expect(db.transactions).to.equal(1);
        expect(revocations.rememberYes(null)).to.equal(false);
    });
});

describe('the revocations endpoint of the Custom API', function () {
    /** Runs getIriosRevocations over these custom objects, with these query parameters. */
    function call(objects, params) {
        var query = null;
        var rendered = null;
        global.request = {
            httpParameterMap: {
                get: function (name) {
                    var value = (params || {})[name];
                    return { submitted: value !== undefined, stringValue: value };
                }
            }
        };
        var position = 0;
        var api = helpers.load('rest-apis/irios-feed/script', {
            'dw/system/RESTResponseMgr': {
                createSuccess: function (body) { return { render: function () { rendered = body; } }; },
                createError: function (status) { return { render: function () { rendered = { status: status }; } }; }
            },
            'dw/system/Logger': { getLogger: function () { return { error: function () {} }; } },
            'dw/object/CustomObjectMgr': {
                queryCustomObjects: function (type, where, order, since) {
                    query = { type: type, where: where, order: order, since: since };
                    return {
                        forward: function (n) { position += n; },
                        hasNext: function () { return position < objects.length; },
                        next: function () { position += 1; return objects[position - 1]; },
                        close: function () {}
                    };
                }
            },
            '*/cartridge/scripts/irios/feed': feed,
            '*/cartridge/scripts/irios/revocation': { TYPE: 'IriosRevocation' }
        });
        api.getIriosRevocations();
        return { query: query, body: rendered };
    }

    var objects = [
        { custom: { ID: 'browser-' + BROWSER, revokedAt: new Date('2026-11-12T08:00:00Z'), browserId: BROWSER } },
        { custom: { ID: 'customer-00123', revokedAt: new Date('2026-11-12T09:00:00Z'), crm: '00123', emailSha256: 'e' } }
    ];

    it('is public to the API client with the c_irios_feed scope, like orders and customers', function () {
        var api = helpers.load('rest-apis/irios-feed/script', {
            'dw/system/RESTResponseMgr': {}, 'dw/system/Logger': {}
        });
        expect(api.getIriosRevocations.public).to.equal(true);
    });

    it('gives the withdrawals recorded since c_updatedSince, oldest first, with their uids', function () {
        var result = call(objects, { c_updatedSince: '2026-11-01T00:00:00Z' });

        expect(result.query.type).to.equal('IriosRevocation');
        expect(result.query.where).to.equal('custom.revokedAt >= {0}');
        expect(result.query.order).to.equal('custom.revokedAt asc');
        expect(result.query.since.toISOString()).to.equal('2026-11-01T00:00:00.000Z');
        expect(result.body).to.deep.equal({
            data: [
                { id: 'browser-' + BROWSER, revokedAt: '2026-11-12T08:00:00.000Z',
                    uids: { crm: null, emailSha256: null, phoneSha256: null, browserId: BROWSER } },
                { id: 'customer-00123', revokedAt: '2026-11-12T09:00:00.000Z',
                    uids: { crm: '00123', emailSha256: 'e', phoneSha256: null, browserId: null } }
            ],
            nextCursor: null
        });
    });

    it('pages by cursor with c_limit, like the other endpoints', function () {
        var first = call(objects, { c_limit: '1' });
        expect(first.body.data.map(function (r) { return r.id; })).to.deep.equal(['browser-' + BROWSER]);
        expect(first.body.nextCursor).to.equal('1');
        expect(first.query.since.getTime()).to.equal(0);

        var second = call(objects, { c_limit: '1', c_cursor: '1' });
        expect(second.body.data.map(function (r) { return r.id; })).to.deep.equal(['customer-00123']);
        expect(second.body.nextCursor).to.equal(null);
    });
});
