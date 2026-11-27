'use strict';

var expect = require('chai').expect;
var crypto = require('crypto');
var helpers = require('./helpers');

/**
 * Stock notices: when an order is placed, the products whose stock it took go to the IRIOS Media sync service, signed
 * with a secret the cartridge generates and the service reads through the feed. Nothing to configure, and the checkout
 * never breaks.
 */

var CONFIG = { configured: true, jsDomain: 'shop.iriosmedia.online', storeId: 42 };

/**
 * dw.* doubles: the custom objects, the HTTP calls made, and crypto done with Node's. Writing a site preference throws,
 * as B2C Commerce does in the storefront (quota object.SitePreferencesPO.readonly).
 */
function world(options) {
    var opts = options || {};
    var objects = {};
    if (opts.secret) {
        objects['IriosSyncSecret/stock-notices'] = { custom: { value: opts.secret } };
    }
    var calls = [];
    var warnings = [];
    var stubs = {
        'dw/system/Site': {
            getCurrent: function () {
                return {
                    setCustomPreferenceValue: function () {
                        throw new Error("Quota 'object.SitePreferencesPO.readonly' does not permit write access");
                    }
                };
            }
        },
        'dw/object/CustomObjectMgr': {
            getCustomObject: function (type, id) { return objects[type + '/' + id] || null; },
            createCustomObject: function (type, id) {
                if (opts.racedBy) {
                    // Another request created it between the read and the write
                    objects[type + '/' + id] = { custom: { value: opts.racedBy } };
                    throw new Error('duplicate key');
                }
                var object = { custom: {} };
                objects[type + '/' + id] = object;
                return object;
            }
        },
        'dw/system/Transaction': { wrap: function (fn) { return fn(); } },
        'dw/system/Logger': {
            getLogger: function () {
                return { warn: function () { warnings.push(Array.prototype.slice.call(arguments)); } };
            }
        },
        'dw/crypto/Encoding': {
            toHex: function (bytes) { return bytes.toString('hex'); },
            toBase64: function (bytes) { return bytes.toString('base64'); }
        },
        'dw/crypto/SecureRandom': function () {
            this.nextBytes = function (n) { return crypto.randomBytes(n); };
        },
        'dw/crypto/Mac': Object.assign(function (algorithm) {
            this.digest = function (input, key) {
                expect(algorithm).to.equal('HmacSHA256');
                return crypto.createHmac('sha256', key).update(input, 'utf8').digest();
            };
        }, { HMAC_SHA_256: 'HmacSHA256' }),
        'dw/net/HTTPClient': function () {
            var call = { headers: {} };
            this.setTimeout = function (ms) { call.timeout = ms; };
            this.open = function (method, url) { call.method = method; call.url = url; };
            this.setRequestHeader = function (name, value) { call.headers[name] = value; };
            this.send = function (body) {
                if (opts.fail) {
                    throw new Error('connection refused');
                }
                call.body = body;
                calls.push(call);
                this.statusCode = opts.status || 200;
            };
        }
    };
    return {
        secret: function () {
            var object = objects['IriosSyncSecret/stock-notices'];
            return object ? object.custom.value : null;
        },
        calls: calls,
        warnings: warnings,
        notice: helpers.load('scripts/irios/stockNotice', stubs)
    };
}

function order(ids) {
    return {
        orderNo: '00001',
        productLineItems: { toArray: function () { return ids.map(function (id) { return { productID: id }; }); } }
    };
}

describe('stock notices to the sync service', function () {
    it('go to the IRIOS Media domain with the Store ID', function () {
        var w = world();
        expect(w.notice.url(CONFIG)).to.equal('https://shop.iriosmedia.online/v1/webhooks/salesforce/42');
        expect(w.notice.url({ configured: false })).to.equal('');
    });

    it('send the products of the order once each, signed with the generated secret', function () {
        var w = world();

        expect(w.notice.send(CONFIG, order(['M1-XS', 'P3', 'M1-XS']))).to.equal(true);

        expect(w.calls).to.have.length(1);
        var call = w.calls[0];
        expect(call.method).to.equal('POST');
        expect(call.url).to.equal('https://shop.iriosmedia.online/v1/webhooks/salesforce/42');
        expect(JSON.parse(call.body)).to.deep.equal({ product_ids: ['M1-XS', 'P3'] });
        expect(call.timeout).to.equal(2000);
        var secret = w.secret();
        expect(secret).to.match(/^[0-9a-f]{48}$/);
        // The same signature the sync service checks: HMAC-SHA256 of the body in base64
        expect(call.headers['X-Irios-Signature'])
            .to.equal(crypto.createHmac('sha256', secret).update(call.body, 'utf8').digest('base64'));
    });

    it('keep the secret once generated', function () {
        var w = world({ secret: 'a'.repeat(48) });
        w.notice.send(CONFIG, order(['P3']));
        expect(w.secret()).to.equal('a'.repeat(48));
    });

    it('keep the secret another request generated at the same moment', function () {
        var w = world({ racedBy: 'c'.repeat(48) });
        expect(w.notice.send(CONFIG, order(['P3']))).to.equal(true);
        expect(w.secret()).to.equal('c'.repeat(48));
        expect(w.calls[0].headers['X-Irios-Signature'])
            .to.equal(crypto.createHmac('sha256', 'c'.repeat(48)).update(w.calls[0].body, 'utf8').digest('base64'));
    });

    it('generate the secret from the feed too, before any order', function () {
        var w = world();
        var sync = w.notice.sync(CONFIG);
        expect(sync.webhookSecret).to.match(/^[0-9a-f]{48}$/);
        expect(w.secret()).to.equal(sync.webhookSecret);
    });

    it('never break the checkout: a failure is only logged', function () {
        var w = world({ fail: true });
        expect(w.notice.send(CONFIG, order(['P3']))).to.equal(false);
        expect(w.warnings).to.have.length(1);

        var refused = world({ status: 401 });
        expect(refused.notice.send(CONFIG, order(['P3']))).to.equal(false);
        expect(refused.warnings[0][2]).to.equal(401);
    });

    it('send nothing without IRIOS Media set up or without products', function () {
        var w = world();
        expect(w.notice.send({ configured: false }, order(['P3']))).to.equal(false);
        expect(w.notice.send(CONFIG, order([]))).to.equal(false);
        expect(w.calls).to.have.length(0);
    });

    it('give the sync service the URL and the secret, or nulls without IRIOS Media', function () {
        var w = world({ secret: 'b'.repeat(48) });
        expect(w.notice.sync(CONFIG)).to.deep.equal({
            webhookUrl: 'https://shop.iriosmedia.online/v1/webhooks/salesforce/42',
            webhookSecret: 'b'.repeat(48)
        });
        expect(w.notice.sync({ configured: false })).to.deep.equal({ webhookUrl: null, webhookSecret: null });
    });
});
