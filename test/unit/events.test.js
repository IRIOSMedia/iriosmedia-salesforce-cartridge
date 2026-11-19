'use strict';

var expect = require('chai').expect;
var events = require('./helpers').load('scripts/irios/events');

describe('events', function () {
    it('product line: string id, price rounded to 2 decimals, quantity ≥ 1', function () {
        expect(events.line(12, { value: 9.999 }, '0')).to.deep.equal({ id: '12', quantity: 1, price: 10 });
        expect(events.line('', 1, 1)).to.equal(null);
    });

    it('a master product page stands for its default variant if in stock, else the first in stock', function () {
        var v1 = { ID: 'v1', online: true, availabilityModel: { inStock: false } };
        var v2 = { ID: 'v2', online: true, availabilityModel: { inStock: true } };
        var master = function (defaultVariant) {
            return { ID: 'm', master: true, variationModel: { variants: [v1, v2], defaultVariant: defaultVariant } };
        };
        expect(events.representative(master(v2)).ID).to.equal('v2');
        expect(events.representative(master(v1)).ID).to.equal('v2');
        var simple = { ID: 's' };
        expect(events.representative(simple)).to.equal(simple);
    });

    it('a quantity change is the difference, as add or remove', function () {
        var before = { id: 'v1', price: 10, quantity: 2 };
        expect(events.cartChange(before, 5)).to.deep.equal({ id: 'add-to-cart', products: [{ id: 'v1', quantity: 3, price: 10 }] });
        expect(events.cartChange(before, 0)).to.deep.equal({ id: 'remove-from-cart', products: [{ id: 'v1', quantity: 2, price: 10 }] });
        expect(events.cartChange(before, 2)).to.equal(null);
        expect(events.cartChange(null, 2)).to.equal(null);
    });

    it('an empty cart has no cart-view', function () {
        expect(events.cartView({ productLineItems: [] })).to.equal(null);
    });
});
