'use strict';

var expect = require('chai').expect;
var pageContext = require('./helpers').load('scripts/irios/pageContext');

var root = { ID: 'root', root: true };
function category(id, name, parent) {
    return { ID: id, displayName: name, parent: parent || root, root: false };
}
var hockey = category('hockey', 'Hockey');
var sticks = category('sticks', 'Sticks', hockey);
var senior = category('senior', 'Senior', sticks);
var offers = category('offers', 'Offers');

describe('pageContext', function () {
    it('category path from the top level, without the catalog root', function () {
        expect(pageContext.categoryPath(senior)).to.deep.equal(['Hockey', 'Sticks', 'Senior']);
    });

    it('product: primary category, else the deepest (lowest ID on a tie); variants use their master', function () {
        expect(pageContext.productCategoryPath({ primaryCategory: offers, onlineCategories: [senior] }))
            .to.deep.equal(['Offers']);
        expect(pageContext.productCategoryPath({ onlineCategories: [offers, senior, sticks] }))
            .to.deep.equal(['Hockey', 'Sticks', 'Senior']);
        var b = category('b', 'B');
        var a = category('a', 'A');
        expect(pageContext.productCategoryPath({ onlineCategories: [b, a] })).to.deep.equal(['A']);
        var master = { onlineCategories: [sticks] };
        expect(pageContext.productCategoryPath({ variant: true, masterProduct: master, onlineCategories: [] }))
            .to.deep.equal(['Hockey', 'Sticks']);
        expect(pageContext.productCategoryPath(null)).to.deep.equal([]);
    });

    it('a type without what it requires gets no type (no ads), never another type', function () {
        expect(pageContext.context('CATEGORY', { category: ['Sticks'] })).to.deep.equal({ pageType: 'CATEGORY', category: ['Sticks'] });
        expect(pageContext.context('CATEGORY', { category: [] })).to.deep.equal({ pageType: '' });
        expect(pageContext.context('PRODUCT_DETAIL', {})).to.deep.equal({ pageType: '' });
        expect(pageContext.context('SEARCH', { searchQuery: '  stick ' })).to.deep.equal({ pageType: 'SEARCH', searchQuery: 'stick' });
        expect(pageContext.context('SEARCH', { searchQuery: ' ' })).to.deep.equal({ pageType: '' });
        expect(pageContext.context('HOMEPAGE', { category: ['x'], searchQuery: 'y' })).to.deep.equal({ pageType: 'HOMEPAGE' });
        expect(pageContext.context('NOPE')).to.deep.equal({ pageType: '' });
    });

    it('a sensitive page is marked, also when it gets no type', function () {
        expect(pageContext.context('CATEGORY', { category: ['Health'], sensitive: true }))
            .to.deep.equal({ pageType: 'CATEGORY', category: ['Health'], sensitive: true });
        expect(pageContext.context('SEARCH', { searchQuery: '', sensitive: true })).to.deep.equal({ pageType: '', sensitive: true });
        expect(pageContext.context('HOMEPAGE', { sensitive: false })).to.deep.equal({ pageType: 'HOMEPAGE' });
    });

    it('a listing without a search or a category is MERCHANDISING when a promotion, a price range or a refinement sets it up', function () {
        expect(pageContext.merchandising({ pmid: 'summer-sale' })).to.equal(true);
        expect(pageContext.merchandising({ pmin: '10', pmax: '50' })).to.equal(true);
        // SFRA's query string reads prefn1/prefv1 into preferences; the raw pair counts as well
        expect(pageContext.merchandising({ preferences: { brand: 'Bauer' } })).to.equal(true);
        expect(pageContext.merchandising({ prefn1: 'brand', prefv1: 'Bauer' })).to.equal(true);
    });

    it('a search or a category listing is never MERCHANDISING, and a listing with nothing to tell gets no type', function () {
        expect(pageContext.merchandising({ q: 'stick', pmid: 'summer-sale' })).to.equal(false);
        expect(pageContext.merchandising({ cgid: 'sticks', preferences: { brand: 'Bauer' } })).to.equal(false);
        expect(pageContext.merchandising({})).to.equal(false);
        expect(pageContext.merchandising({ srule: 'top-sellers', sz: '24', start: '0' })).to.equal(false);
        expect(pageContext.merchandising({ pmid: ' ', preferences: { brand: '' }, prefn1: 'brand' })).to.equal(false);
        expect(pageContext.merchandising(null)).to.equal(false);
    });

    it('the search is cut to 255 characters', function () {
        expect(pageContext.context('SEARCH', { searchQuery: new Array(300).join('a') }).searchQuery).to.have.length(255);
    });
});
