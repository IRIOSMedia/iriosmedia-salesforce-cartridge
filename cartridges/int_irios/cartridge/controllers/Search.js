'use strict';

var server = require('server');
var pageContext = require('*/cartridge/scripts/irios/pageContext');
var viewData = require('*/cartridge/scripts/irios/viewData');
var sensitive = require('*/cartridge/scripts/irios/sensitive');

server.extend(module.superModule);

/**
 * Search results (q, even if refined by a category) are SEARCH; a category listing without a search, CATEGORY. A
 * sensitive category (or a search inside one, or any search with "Treat all searches as sensitive") is a sensitive
 * page: viewData leaves out its events. A listing with neither, set up by a promotion (pmid), a price range or
 * refinements such as a brand, is MERCHANDISING; anything else gets no type (no auction).
 */
server.append('Show', function (req, res, next) {
    var q = req.querystring.q;
    var cgid = req.querystring.cgid;
    var category = cgid ? require('dw/catalog/CatalogMgr').getCategory(cgid) : null;
    if (q) {
        viewData.setPage(res, pageContext.context('SEARCH', {
            searchQuery: q,
            sensitive: sensitive.search() || (!!cgid && sensitive.category(category))
        }), [{ id: 'search', value: String(q).trim() }]);
    } else if (cgid) {
        var path = category ? pageContext.categoryPath(category) : [];
        viewData.setPage(res, pageContext.context('CATEGORY', { category: path, sensitive: sensitive.category(category) }),
            path.length ? [{ id: 'category-view', value: path.join(' > ') }] : []);
    } else if (pageContext.merchandising(req.querystring)) {
        viewData.setPage(res, pageContext.context('MERCHANDISING'), []);
    }
    next();
});

module.exports = server.exports();
