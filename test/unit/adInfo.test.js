'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

/**
 * «About this ad» (DSA, art. 26.1): the storefront must be able to show it in its own language, and must show it
 * even when nobody has translated it.
 */
function adInfo(bundle) {
    return helpers.load('scripts/irios/adInfo', {
        'dw/web/Resource': {
            msg: function (key) {
                return Object.prototype.hasOwnProperty.call(bundle || {}, key) ? bundle[key] : key;
            }
        }
    });
}

describe('«About this ad» texts', function () {
    it('without a resource bundle the English wording is used', function () {
        var texts = adInfo({}).build('');

        expect(texts.title).to.equal('About this ad');
        expect(texts.reasons.SEARCH).to.equal('The search terms you have used.');
        expect(texts.privacyUrl).to.equal('');
    });

    it('a storefront translates them in its own cartridge', function () {
        var texts = adInfo({
            'irios.adinfo.title': 'Why you see this ad',
            'irios.adinfo.reason.search': 'The search terms you typed.'
        }).build('https://shop.example/privacy');

        expect(texts.title).to.equal('Why you see this ad');
        expect(texts.reasons.SEARCH).to.equal('The search terms you typed.');
        expect(texts.ok).to.equal('Got it'); // the ones it did not translate
        expect(texts.privacyUrl).to.equal('https://shop.example/privacy');
    });

    it('every reason IRIOS can give has a text', function () {
        var texts = adInfo({}).build('');

        expect(Object.keys(texts.reasons)).to.deep.equal([
            'SEARCH', 'STORE_CATEGORY', 'PAGE_TYPE', 'LOCATION', 'LANGUAGE', 'DEVICE', 'CUSTOM_PARAM', 'SEGMENT',
            'ADVERTISER_AUDIENCE'
        ]);
        Object.keys(texts.reasons).forEach(function (key) {
            expect(texts.reasons[key]).to.be.a('string').and.not.equal('');
        });
    });
});
