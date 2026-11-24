'use strict';

var expect = require('chai').expect;
var helpers = require('./helpers');

var selectors = helpers.load('scripts/irios/selectors');

/**
 * The ads are placed by finding things in the storefront's HTML, so a storefront that renders something else needs
 * them changed. That has to be possible from Business Manager: otherwise every theme means a new version of the
 * cartridge.
 */
describe('theme selectors', function () {
    it('a storefront can change where its grid is', function () {
        var result = selectors.build('{"grid": ".my-grid"}');

        expect(result.grid).to.equal('.my-grid');
        expect(result.item).to.equal(selectors.DEFAULTS.item); // the rest keep theirs
    });

    it('what is not given keeps the tested default', function () {
        expect(selectors.build('')).to.deep.equal(selectors.DEFAULTS);
        expect(selectors.build(null)).to.deep.equal(selectors.DEFAULTS);
    });

    it('an empty value is ignored instead of leaving the storefront without ads', function () {
        var result = selectors.build('{"grid": "  ", "item": ""}');

        expect(result.grid).to.equal(selectors.DEFAULTS.grid);
        expect(result.item).to.equal(selectors.DEFAULTS.item);
    });

    it('something that is not a selector changes nothing', function () {
        var result = selectors.build('{"grid": ["no"], "item": null, "invented": ".x"}');

        expect(result.grid).to.equal(selectors.DEFAULTS.grid);
        expect(result.item).to.equal(selectors.DEFAULTS.item);
        expect(result.invented).to.equal(undefined); // only the ones the JS looks for
    });

    it('there is no home page selector: the home page is placed by hand', function () {
        expect(selectors.build('{"homeContent": ".my-home"}').homeContent).to.equal(undefined);
    });

    it('a preference that is not JSON leaves the storefront as it is, not broken', function () {
        expect(selectors.build('{nope')).to.deep.equal(selectors.DEFAULTS);
    });

    it('every place the JS looks for is there', function () {
        expect(Object.keys(selectors.DEFAULTS)).to.deep.equal([
            'grid', 'item', 'listingControls', 'sidebar', 'productTabs', 'related', 'suggestions', 'suggestionItem'
        ]);
    });
});
