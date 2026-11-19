'use strict';

var expect = require('chai').expect;
var crypto = require('crypto');
var helpers = require('./helpers');

/**
 * The feed the IRIOS Media sync service reads. The point of it is that the identifiers are hashed **here**: nothing
 * that leaves Salesforce may contain an email, a phone or a name.
 */

function sha256Hex(text) {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

var identity = helpers.load('scripts/irios/identity');
var feed = helpers.load('scripts/irios/feed', { '*/cartridge/scripts/irios/identity': identity });

var EMAIL = 'Ana@Example.com ';
var EMAIL_HASH = sha256Hex('ana@example.com');
var PHONE_HASH = sha256Hex('+34600123123');
var COOKIE = '6f9619ff-8b86-4d01-b42d-00cf4fc964ff';

/** A dw.value.Money. */
function money(value) {
    return value === null ? { available: false } : { value: value, available: true };
}

/** A dw.order.Order as the custom API reads it. */
function order(custom, items) {
    return {
        orderNo: '00000004',
        creationDate: new Date('2026-11-11T12:21:12Z'),
        lastModified: new Date('2026-11-11T13:51:59Z'),
        status: { value: 'new' },
        confirmationStatus: { value: 'confirmed' },
        paymentStatus: { value: 'paid' },
        customerNo: null,
        customerEmail: EMAIL,
        currencyCode: 'EUR',
        custom: custom,
        billingAddress: { countryCode: { value: 'ES' }, stateCode: 'CA', postalCode: '11001', phone: '600 123 123' },
        totalGrossPrice: money(49.9),
        totalTax: money(6.94),
        merchandizeTotalGrossPrice: money(41.9),
        adjustedMerchandizeTotalGrossPrice: money(39.9),
        merchandizeTotalNetPrice: money(34.63),
        adjustedMerchandizeTotalNetPrice: money(32.98),
        shippingTotalGrossPrice: money(5),
        shippingTotalNetPrice: money(4.13),
        productLineItems: { toArray: function () { return items; } }
    };
}

function line(extra) {
    return Object.assign({
        productID: 'M1-XS',
        quantityValue: 2,
        basePrice: money(20.95),
        adjustedGrossPrice: money(39.9),
        adjustedNetPrice: money(32.98),
        product: { variant: true, masterProduct: { ID: 'M1' } }
    }, extra || {});
}

describe('the feed the sync service reads', function () {
    it('an order leaves with its identifiers hashed and nothing in clear', function () {
        var result = feed.order(order({ iriosUid: 'fc:' + COOKIE, iriosConsent: true }, [line()]), true, sha256Hex);

        expect(result.uids).to.deep.equal({
            crm: null, emailSha256: EMAIL_HASH, phoneSha256: PHONE_HASH, browserId: COOKIE
        });
        expect(JSON.stringify(result)).to.not.contain('ana@example.com');
        expect(JSON.stringify(result)).to.not.contain('600');
        // Of the address, only what IRIOS Media uses as traits
        expect(result.address).to.deep.equal({ country: 'ES', region: 'CA', postcode: '11001' });
    });

    it('its amounts and its lines, with taxes when the site works in gross', function () {
        var result = feed.order(order({ iriosConsent: true }, [line()]), true, sha256Hex);

        expect(result.number).to.equal('00000004');
        expect(result.createdAt).to.equal('2026-11-11T12:21:12.000Z');
        expect(result.updatedAt).to.equal('2026-11-11T13:51:59.000Z');
        expect(result.gross).to.equal(true);
        expect(result.total).to.equal(49.9);
        expect(result.subtotal).to.equal(41.9);
        expect(result.tax).to.equal(6.94);
        expect(result.shipping).to.equal(5);
        expect(result.discount).to.equal(2);
        expect(result.items).to.deep.equal([
            { productId: 'M1-XS', parentId: 'M1', quantity: 2, price: 20.95, priceAfterDiscounts: 19.95 }
        ]);
    });

    it('a site that works in net sends its amounts without taxes', function () {
        var result = feed.order(order({ iriosConsent: true }, [line()]), false, sha256Hex);

        expect(result.gross).to.equal(false);
        expect(result.subtotal).to.equal(34.63);
        expect(result.shipping).to.equal(4.13);
        expect(result.discount).to.equal(1.65);
        expect(result.items[0].priceAfterDiscounts).to.equal(16.49);
    });

    it('what the shopper answered travels with the order', function () {
        expect(feed.order(order({ iriosConsent: true }, []), true, sha256Hex).consent).to.equal(true);
        expect(feed.order(order({ iriosConsent: false }, []), true, sha256Hex).consent).to.equal(false);
        expect(feed.order(order({}, []), true, sha256Hex).consent).to.equal(false);
        expect(feed.order(order(null, []), true, sha256Hex).consent).to.equal(false);
    });

    it('a browser id that was tampered with is not sent', function () {
        expect(feed.order(order({ iriosUid: '<script>' }, []), true, sha256Hex).uids.browserId).to.equal(null);
    });

    it('a registered buyer is told apart by their customer number', function () {
        var registered = order({ iriosConsent: true }, []);
        registered.customerNo = '00001';

        var result = feed.order(registered, true, sha256Hex);

        expect(result.registered).to.equal(true);
        expect(result.uids.crm).to.equal('00001');
        expect(feed.order(order({}, []), true, sha256Hex).registered).to.equal(false);
    });

    it('an order with no amounts and no lines does not break the feed', function () {
        var empty = {
            orderNo: '5', custom: {}, productLineItems: null,
            totalGrossPrice: money(null), merchandizeTotalGrossPrice: money(null)
        };

        var result = feed.order(empty, true, sha256Hex);

        expect(result.total).to.equal(null);
        expect(result.discount).to.equal(0);
        expect(result.items).to.deep.equal([]);
        expect(result.address).to.equal(null);
        expect(result.uids).to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null, browserId: null });
    });

    it('reads what B2C Commerce gives in any of its shapes', function () {
        // Collections (toArray), Java-like lists (length) and plain arrays
        expect(feed.list({ toArray: function () { return [1, 2]; } })).to.deep.equal([1, 2]);
        expect(feed.list({ length: 2, 0: 'a', 1: 'b' })).to.deep.equal(['a', 'b']);
        expect(feed.list([1])).to.deep.equal([1]);
        expect(feed.list(null)).to.deep.equal([]);
        // Money, a plain number, and an amount the order does not have
        expect(feed.money({ value: 1.5, available: true })).to.equal(1.5);
        expect(feed.money(2)).to.equal(2);
        expect(feed.money({ available: false })).to.equal(null);
        expect(feed.money({ value: 'nope', available: true })).to.equal(null);
        expect(feed.money(null)).to.equal(null);
        // Dates, and a date that is already text
        expect(feed.instant(new Date('2026-01-02T03:04:05Z'))).to.equal('2026-01-02T03:04:05.000Z');
        expect(feed.instant('2026-01-02')).to.equal('2026-01-02');
        expect(feed.instant(null)).to.equal(null);
        // A country code that is a plain string instead of an EnumValue
        expect(feed.address({ countryCode: 'ES' })).to.deep.equal({ country: 'ES', region: null, postcode: null });
        expect(feed.address(null)).to.equal(null);
    });

    it('a line that is not a variant has no master, and one with no quantity is not divided', function () {
        var simple = line({ product: { variant: false }, quantityValue: 0, adjustedGrossPrice: money(10) });

        var result = feed.order(order({}, [simple, line({ product: null })]), true, sha256Hex);

        expect(result.items[0].parentId).to.equal(null);
        expect(result.items[0].priceAfterDiscounts).to.equal(20.95); // the base price, not a division by zero
        expect(result.items[1].parentId).to.equal(null);
    });

    it('a quantity that comes as a dw.value.Quantity is read too', function () {
        var item = line({ quantityValue: null, quantity: { value: 2 } });

        expect(feed.order(order({}, [item]), true, sha256Hex).items[0].quantity).to.equal(2);
    });

    it('a customer leaves with their identifiers hashed and their address as traits', function () {
        var profile = {
            customerNo: '00001',
            email: EMAIL,
            phoneMobile: '600123123',
            creationDate: new Date('2026-09-01T10:00:00Z'),
            lastModified: new Date('2026-11-11T13:52:15Z'),
            addressBook: { preferredAddress: { countryCode: { value: 'ES' }, stateCode: 'M', postalCode: '28001' } }
        };

        var result = feed.customer(profile, sha256Hex);

        expect(result).to.deep.equal({
            id: '00001',
            createdAt: '2026-09-01T10:00:00.000Z',
            updatedAt: '2026-11-11T13:52:15.000Z',
            // A customer has no browser id: that one belongs to an order
            uids: { crm: '00001', emailSha256: EMAIL_HASH, phoneSha256: PHONE_HASH },
            address: { country: 'ES', region: 'M', postcode: '28001' }
        });
        expect(JSON.stringify(result)).to.not.contain('ana@example.com');
    });
});

describe('phone numbers', function () {
    it('an international number is taken as it is', function () {
        expect(identity.e164('+34 600 123 123')).to.equal('+34600123123');
        expect(identity.e164('0034600123123')).to.equal('+34600123123');
    });

    it('a national one only when the country is known', function () {
        expect(identity.e164('600 123 123', 'ES')).to.equal('+34600123123');
        expect(identity.e164('0600123123', 'FR')).to.equal('+33600123123'); // the trunk prefix goes
        expect(identity.e164('600123123', 'JP')).to.equal(null); // a country without a calling code here
        expect(identity.e164('600123123', null)).to.equal(null);
    });

    it('what is not a phone number of that country is not sent', function () {
        // Hashing a wrong number would file the purchase under somebody else's identifier
        expect(identity.e164('123', 'ES')).to.equal(null);
        expect(identity.e164('60012312345', 'ES')).to.equal(null);
        expect(identity.e164('', 'ES')).to.equal(null);
        expect(identity.e164(null, 'ES')).to.equal(null);
    });

    it('hashedUids drops what it cannot use instead of sending it wrong', function () {
        var uids = identity.hashedUids(null, 'no-es-un-correo', '123', 'ES', sha256Hex);

        expect(uids).to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null });
    });
});
