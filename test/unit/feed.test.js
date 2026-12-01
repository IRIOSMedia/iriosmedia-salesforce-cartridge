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
        expect(result.items).to.have.length(1);
        expect(result.items[0]).to.include(
            { productId: 'M1-XS', parentId: 'M1', quantity: 2, price: 20.95, priceAfterDiscounts: 19.95 }
        );
    });

    it('a gross site with two tax rates gives the exact amounts without taxes, line by line', function () {
        // 2 × 12.10 at 21 % with 10 % off the product, 1 × 11.00 at 10 %, then 10 % off the order and shipping at 21 %
        var shirt = line({
            productID: 'SHIRT', quantityValue: 2, basePrice: money(12.1), taxRate: 0.21,
            netPrice: money(20), grossPrice: money(24.2), tax: money(4.2),
            adjustedNetPrice: money(18), adjustedGrossPrice: money(21.78), adjustedTax: money(3.78)
        });
        var book = line({
            productID: 'BOOK', quantityValue: 1, basePrice: money(11), taxRate: 0.1, product: { variant: false },
            netPrice: money(10), grossPrice: money(11), tax: money(1),
            adjustedNetPrice: money(10), adjustedGrossPrice: money(11), adjustedTax: money(1)
        });
        var o = Object.assign(order({}, [shirt, book]), {
            merchandizeTotalNetPrice: money(30),
            merchandizeTotalGrossPrice: money(35.2),
            adjustedMerchandizeTotalNetPrice: money(25.2),
            adjustedMerchandizeTotalGrossPrice: money(29.5),
            shippingTotalNetPrice: money(4),
            adjustedShippingTotalNetPrice: money(4),
            shippingTotalGrossPrice: money(4.84),
            totalTax: money(5.14),
            totalGrossPrice: money(34.34)
        });

        var result = feed.order(o, true, sha256Hex);

        expect(result).to.include({ subtotalNet: 30, discountNet: 4.8, shippingNet: 4, taxTotal: 5.14, total: 34.34 });
        // What was paid is exactly the net amounts plus the taxes
        expect(Math.round((result.subtotalNet - result.discountNet + result.shippingNet + result.taxTotal) * 100) / 100)
            .to.equal(result.total);
        // The amounts the site shows keep their meaning
        expect(result).to.include({ subtotal: 35.2, shipping: 4.84, discount: 5.7, gross: true });
        expect(result.items[0]).to.include({
            taxRate: 0.21, netPrice: 20, grossPrice: 24.2, tax: 4.2,
            adjustedNetPrice: 18, adjustedGrossPrice: 21.78, adjustedTax: 3.78,
            unitPriceNet: 10, unitPriceGross: 12.1, adjustedUnitPriceNet: 9, adjustedUnitPriceGross: 10.89
        });
        expect(result.items[1]).to.include({
            taxRate: 0.1, netPrice: 10, grossPrice: 11, tax: 1,
            unitPriceNet: 10, unitPriceGross: 11, adjustedUnitPriceNet: 10, adjustedUnitPriceGross: 11
        });
    });

    it('a net site gives the same amounts, with the shipping after its discount', function () {
        var item = line({
            quantityValue: 3, basePrice: money(10), taxRate: 0.19,
            netPrice: money(30), grossPrice: money(35.7), tax: money(5.7),
            adjustedNetPrice: money(25), adjustedGrossPrice: money(29.75), adjustedTax: money(4.75)
        });
        var o = Object.assign(order({}, [item]), {
            merchandizeTotalNetPrice: money(30),
            adjustedMerchandizeTotalNetPrice: money(25),
            shippingTotalNetPrice: money(5),
            adjustedShippingTotalNetPrice: money(0), // free shipping
            totalTax: money(4.75),
            totalGrossPrice: money(29.75)
        });

        var result = feed.order(o, false, sha256Hex);

        expect(result).to.include({ subtotalNet: 30, discountNet: 5, shippingNet: 0, taxTotal: 4.75, total: 29.75 });
        expect(result).to.include({ subtotal: 30, shipping: 5, discount: 5, gross: false });
        expect(result.items[0]).to.include({
            unitPriceNet: 10, unitPriceGross: 11.9, adjustedUnitPriceNet: 8.3333, adjustedUnitPriceGross: 9.9167,
            priceAfterDiscounts: 8.33
        });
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
        expect(feed.order(order({ iriosUid: '<script>', iriosConsent: true }, []), true, sha256Hex).uids.browserId)
            .to.equal(null);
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
        expect(result).to.include({ subtotalNet: null, discountNet: null, shippingNet: null, taxTotal: null });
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
        expect(result.items[0].adjustedUnitPriceGross).to.equal(null);
        expect(result.items[0].taxRate).to.equal(null);
        expect(result.items[1].parentId).to.equal(null);
    });

    it('a quantity that comes as a dw.value.Quantity is read too', function () {
        var item = line({ quantityValue: null, quantity: { value: 2 } });

        expect(feed.order(order({}, [item]), true, sha256Hex).items[0].quantity).to.equal(2);
    });

    it('its payment and shipping methods, by the names the shopper saw at the checkout', function () {
        var o = order({ iriosConsent: true }, [line()]);
        o.paymentInstruments = { toArray: function () { return [{ paymentMethod: 'CREDIT_CARD' }]; } };
        o.shipments = [{ shippingMethodID: '001', shippingMethod: { displayName: 'Ground' } }];
        var names = { CREDIT_CARD: 'Credit Card' };

        var result = feed.order(o, true, sha256Hex, function (id) { return names[id] || null; });

        expect(result.paymentMethod).to.equal('Credit Card');
        expect(result.shippingMethod).to.equal('Ground');
    });

    it('several methods go together once each, and a method without a name goes by its ID', function () {
        var o = order({ iriosConsent: true }, [line()]);
        o.paymentInstruments = [{ paymentMethod: 'GIFT_CERTIFICATE' }, { paymentMethod: 'CREDIT_CARD' }];
        o.shipments = [
            { shippingMethodID: '001', shippingMethod: { displayName: 'Ground' } },
            { shippingMethodID: '001', shippingMethod: { displayName: 'Ground' } },
            { shippingMethodID: '005', shippingMethod: null }
        ];

        var result = feed.order(o, true, sha256Hex, function (id) {
            return id === 'CREDIT_CARD' ? 'Credit Card' : null;
        });

        expect(result.paymentMethod).to.equal('GIFT_CERTIFICATE, Credit Card');
        expect(result.shippingMethod).to.equal('Ground, 005');
    });

    it('an order without payments or shipments sends both methods as null', function () {
        var result = feed.order(order({ iriosConsent: true }, [line()]), true, sha256Hex);

        expect(result.paymentMethod).to.equal(null);
        expect(result.shippingMethod).to.equal(null);
    });

    it('a customer leaves with their identifiers hashed and their address as traits', function () {
        var profile = {
            customerNo: '00001',
            email: EMAIL,
            phoneMobile: '600123123',
            creationDate: new Date('2026-09-01T10:00:00Z'),
            lastModified: new Date('2026-11-11T13:52:15Z'),
            addressBook: { preferredAddress: { countryCode: { value: 'ES' }, stateCode: 'M', postalCode: '28001' } },
            custom: { iriosConsent: true }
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

    it('an order placed without consent is the purchase alone: no identifiers and no address', function () {
        [{ iriosConsent: false, iriosUid: 'fc:' + COOKIE }, {}, null].forEach(function (custom) {
            var withoutConsent = order(custom, [line()]);
            withoutConsent.customerNo = '00001';

            var result = feed.order(withoutConsent, true, sha256Hex);

            expect(result.uids).to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null, browserId: null });
            expect(result.address).to.equal(null);
            expect(result.consent).to.equal(false);
            // The purchase itself is still there
            expect(result.registered).to.equal(true);
            expect(result.total).to.equal(49.9);
            expect(result.items).to.have.length(1);
        });
    });

    it('a customer whose latest answer is not yes leaves without identifiers and without address', function () {
        var profile = {
            customerNo: '00001', email: EMAIL, phoneMobile: '600123123',
            addressBook: { preferredAddress: { countryCode: { value: 'ES' }, stateCode: 'M', postalCode: '28001' } },
            custom: { iriosConsent: false }
        };

        var result = feed.customer(profile, sha256Hex);

        expect(result.uids).to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null });
        expect(result.address).to.equal(null);
        expect(feed.customer(Object.assign({}, profile, { custom: null }), sha256Hex).uids.crm).to.equal(null);
    });

    it('a consent withdrawal leaves with the same uids as an order', function () {
        var result = feed.revocation({
            custom: { ID: 'customer-00001', revokedAt: new Date('2026-11-12T08:00:00Z'), crm: '00001', emailSha256: EMAIL_HASH }
        });

        expect(result).to.deep.equal({
            id: 'customer-00001',
            revokedAt: '2026-11-12T08:00:00.000Z',
            uids: { crm: '00001', emailSha256: EMAIL_HASH, phoneSha256: null, browserId: null }
        });
        expect(feed.revocation({ custom: { ID: 'browser-' + COOKIE, browserId: COOKIE } }).uids)
            .to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null, browserId: COOKIE });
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
        var uids = identity.hashedUids(null, 'not-an-email', '123', 'ES', sha256Hex);

        expect(uids).to.deep.equal({ crm: null, emailSha256: null, phoneSha256: null });
    });
});
