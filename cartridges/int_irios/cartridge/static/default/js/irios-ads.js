/*
 * IRIOS Media for Salesforce B2C Commerce (SFRA): Sponsored Products.
 *
 * On the search results page an auction is requested with IriosLoader and the ads are read with getAds() (API
 * documented at doc.iriosmedia.com, "Retrieving ads without rendering"), without render(). The winning products are
 * rendered by the storefront itself (Irios-Cards renders SFRA's own product tile), so an ad looks exactly like a
 * result, and are inserted at their positions with the "Sponsored" label. In the search box, the same for the
 * suggestions panel (IRIOS page type SEARCH_BAR): at most one ad, at the top.
 *
 * Ads are requested with or without consent: without it they are contextual (no uids and no session).
 * Nothing here may break the storefront: every step is guarded.
 */
(function () {
	'use strict';

	var sfcc = window.IriosSfcc;
	var adInfo = window.IriosSfccAdInfo;
	if ( ! sfcc || ! sfcc._internal || ! adInfo ) {
		return;
	}
	var cfg = sfcc._internal.cfg;
	var adUser = sfcc._internal.adUser;
	var loadLoader = sfcc._internal.loadLoader;
	var nativeOf = adInfo.nativeOf;
	var assign = adInfo.assign;

	/** Anti-flicker: the results wait for the ads, but never longer than this. */
	var REVEAL_MS = 1500;
	/** Live search: the auction goes after the shopper stops typing, and before the magnifier. */
	var SEARCH_BAR_MS = 250;
	// Max time the suggestions panel stays hidden waiting for its ad: then it shows, with or without it
	var LIVE_HOLD_MS = 600;
	var TITLE_SELECTOR = '.pdp-link, .product-tile .link, .link, .product-name, h2, h3';
	/** Links that add to the cart: they do not go to the product page, so they are not ad clicks. */
	var CART_LINK_SELECTOR = '[data-pid].add-to-cart, .add-to-cart, .quickview';

	function selector( name, fallback ) {
		var given = cfg.selectors && cfg.selectors[ name ];
		return typeof given === 'string' && given.trim() ? given : fallback;
	}

	var GRID_SELECTOR = selector( 'grid', '.product-grid, .search-result-items' );
	var ITEM_SELECTOR = selector( 'item', '.product-grid > div, .product[data-pid], .grid-tile' );
	var SUGGESTIONS_SELECTOR = selector( 'suggestions', '.suggestions' );
	var SUGGESTION_ITEM_SELECTOR = selector( 'suggestionItem', '.suggestions .item, .suggestions .product-suggestions .item' );

	// ---- Anti-flicker ---------------------------------------------------------------------------------------------

	var revealed = false;
	function revealResults() {
		if ( revealed ) {
			return;
		}
		revealed = true;
		document.documentElement.classList.remove( 'irios-waiting' );
	}
	window.setTimeout( revealResults, REVEAL_MS );

	// ---- Auction --------------------------------------------------------------------------------------------------

	/**
	 * Sponsored Products auction for a search term. Every ad unit goes in the same auction and asks for as many ads
	 * as it has positions.
	 *
	 * @param {Array} units - [{adUnit, auth, positions}]
	 * @param {string} pageType - SEARCH on the results page, SEARCH_BAR in the search box
	 * @param {string} searchQuery - what the shopper typed
	 * @returns {Promise<Array>} [{position, response}], sorted by position; empty if there are no winners
	 */
	function auction( units, pageType, searchQuery ) {
		var valid = ( units || [] ).filter( function ( u ) {
			return u && u.adUnit && u.auth && u.positions && u.positions.length;
		} );
		// Same language as every other auction; irios-loader.js rejects a product auction without a valid one
		var language = sfcc._internal.auctionLanguage();
		if ( ! valid.length || ! searchQuery || ! language ) {
			return Promise.resolve( [] );
		}
		return loadLoader()
			.then( function () {
				var loader = new window.IriosLoader( assign( adUser( pageType ), {
					pageType: pageType,
					searchQuery: String( searchQuery ).slice( 0, 255 ),
					language: language,
					adUnits: valid.map( function ( u ) {
						return { id: u.adUnit, auth: u.auth, type: 'product', maxAds: u.positions.length };
					} )
				} ) );
				if ( typeof loader.getAds === 'function' ) {
					return Promise.all( valid.map( function ( u ) {
						return loader.getAds( u.adUnit );
					} ) ).then( function ( lists ) {
						return [].concat.apply( [], lists );
					} );
				}
				return loader.adResponsesPromise; // loaders older than getAds(): all the responses at once
			} )
			.then( function ( responses ) {
				return placeWinners( valid, responses || [] );
			} );
	}

	/**
	 * Assigns the winners to the positions: each ad unit's winners, in IRIOS order, fill its positions from lowest
	 * to highest. A product that already won in another ad unit is not repeated.
	 *
	 * @param {Array} units - [{adUnit, auth, positions}]
	 * @param {Array} responses - the ad responses
	 * @returns {Array} [{position, response}]
	 */
	function placeWinners( units, responses ) {
		var used = {};
		var placements = [];
		units.forEach( function ( unit ) {
			var positions = unit.positions.slice().sort( function ( a, b ) {
				return a - b;
			} );
			var next = 0;
			responses
				.filter( function ( r ) {
					var creative = nativeOf( r );
					return r && Number( r.adUnitId ) === Number( unit.adUnit ) && creative && creative.product && creative.product.id;
				} )
				.sort( function ( a, b ) {
					return ( a.position || 0 ) - ( b.position || 0 );
				} )
				.forEach( function ( r ) {
					var id = String( nativeOf( r ).product.id );
					if ( next >= positions.length || used[ id ] ) {
						return;
					}
					used[ id ] = true;
					placements.push( { position: positions[ next++ ], response: r } );
				} );
		} );
		return placements.sort( function ( a, b ) {
			return a.position - b.position;
		} );
	}

	/**
	 * The storefront's own tile for each advertised product (Irios-Cards renders SFRA's product tile).
	 *
	 * @param {Array} ids - product ids
	 * @returns {Promise<Object>} tile element by product id
	 */
	function cards( ids ) {
		if ( ! ids.length || ! cfg.urls || ! cfg.urls.cards || ! window.fetch ) {
			return Promise.resolve( {} );
		}
		return window
			.fetch( cfg.urls.cards + ( cfg.urls.cards.indexOf( '?' ) === -1 ? '?' : '&' ) + 'ids=' + encodeURIComponent( ids.join( ',' ) ), {
				credentials: 'same-origin'
			} )
			.then( function ( r ) {
				return r.ok ? r.text() : '';
			} )
			.then( function ( html ) {
				var holder = document.createElement( 'div' );
				holder.innerHTML = html;
				var byId = {};
				Array.prototype.forEach.call( holder.querySelectorAll( '[data-irios-card]' ), function ( node ) {
					byId[ node.getAttribute( 'data-irios-card' ) ] = node;
				} );
				return byId;
			} )
			.catch( function () {
				return {};
			} );
	}

	// ---- Search results -------------------------------------------------------------------------------------------

	/** The results grid of this page (not the recommendations carousel). */
	function findGrid() {
		return Array.prototype.find.call( document.querySelectorAll( GRID_SELECTOR ), function ( el ) {
			return ! el.closest( '.recommendations, .einstein-carousel, .product-slider, footer, header' );
		} ) || null;
	}

	/**
	 * Places the ad at its position (1 = first) counting only the visible children; if there are fewer, at the end.
	 * The ads are placed from lowest to highest, so each one counts the previous ones.
	 *
	 * @param {Element} grid - the results grid
	 * @param {Element} item - the ad
	 * @param {number} position - 1-based position
	 */
	function placeAt( grid, item, position ) {
		var visible = Array.prototype.filter.call( grid.children, function ( el ) {
			return el.style.display !== 'none' && ! el.hidden && el.tagName !== 'SCRIPT' && el.tagName !== 'TEMPLATE';
		} );
		var before = visible[ position - 1 ];
		if ( before ) {
			grid.insertBefore( item, before );
		} else {
			grid.appendChild( item );
		}
	}

	/** A grid child built like the organic ones (SFRA wraps each tile in a column), with the tile inside. */
	function wrap( grid, tile ) {
		var organic = Array.prototype.find.call( grid.children, function ( el ) {
			return el.matches( ITEM_SELECTOR ) && ! el.classList.contains( 'irios-sponsored' );
		} );
		var item;
		if ( organic && ! organic.matches( '[data-pid]' ) ) {
			item = document.createElement( organic.tagName );
			item.className = organic.className;
			item.appendChild( tile );
		} else {
			item = tile;
		}
		item.classList.add( 'irios-sponsored' );
		return item;
	}

	/** The organic result of this product on the page, to hide it and not show it twice. */
	function duplicateOf( grid, productId ) {
		var tile = grid.querySelector( '[data-pid="' + String( productId ).replace( /"/g, '' ) + '"]' );
		if ( ! tile || tile.classList.contains( 'irios-sponsored' ) ) {
			return null;
		}
		var item = tile;
		while ( item && item.parentElement !== grid ) {
			item = item.parentElement;
		}
		return item && ! item.classList.contains( 'irios-sponsored' ) ? item : null;
	}

	function renderSearchAds() {
		var sponsored = cfg.sponsored;
		var query = cfg.page && cfg.page.searchQuery;
		var grid = findGrid();
		if ( ! sponsored || ! query || ! grid || grid.getAttribute( 'data-irios-ads' ) ) {
			revealResults();
			return;
		}
		grid.setAttribute( 'data-irios-ads', '1' );
		auction( sponsored.units, 'SEARCH', query )
			.then( function ( placements ) {
				if ( ! placements.length ) {
					return null;
				}
				return cards( placements.map( function ( p ) {
					return String( nativeOf( p.response ).product.id );
				} ) ).then( function ( byId ) {
					insert( grid, placements, byId );
				} );
			} )
			.catch( function () {
				// never break the storefront
			} )
			.then( revealResults, revealResults );
	}

	function insert( grid, placements, byId ) {
		var items = [];
		// First hide the repeated organic results, then place the ads: the positions count the grid as it ends up
		placements.forEach( function ( p ) {
			var id = String( nativeOf( p.response ).product.id );
			var tile = byId[ id ];
			if ( ! tile ) {
				return; // the product is not available in the storefront: neither shown nor tracked
			}
			var duplicate = duplicateOf( grid, id );
			if ( duplicate ) {
				duplicate.style.display = 'none';
			}
			items.push( { item: wrap( grid, tile ), placement: p } );
		} );
		items.forEach( function ( entry ) {
			placeAt( grid, entry.item, entry.placement.position );
			adInfo.addLabel( entry.item, entry.placement.response, TITLE_SELECTOR );
			adInfo.trackAd( entry.item, entry.placement.response, CART_LINK_SELECTOR, 'SEARCH' );
		} );
	}

	// ---- Search box (SEARCH_BAR) ----------------------------------------------------------------------------------

	/**
	 * One ad at the top of the suggestions panel: the ad unit with the lowest position, with a single position. The
	 * sponsored row is a copy of a product suggestion, with the advertised product's link, image and name, so it
	 * looks like the rest.
	 */
	function liveSearchUnits() {
		var best = null;
		( ( cfg.sponsored && cfg.sponsored.units ) || [] ).forEach( function ( unit ) {
			if ( unit.positions && unit.positions.length && ( ! best || Math.min.apply( null, unit.positions ) < Math.min.apply( null, best.positions ) ) ) {
				best = unit;
			}
		} );
		return best ? [ { adUnit: best.adUnit, auth: best.auth, positions: [ 1 ] } ] : null;
	}

	function suggestionQuery() {
		var input = document.querySelector( 'input.search-field, input[name="q"]' );
		return input ? String( input.value || '' ).trim() : '';
	}

	/** Hides the suggestions panel while its ad is on the way, for at most LIVE_HOLD_MS, so it does not jump. */
	function holdPanel( panel ) {
		if ( panel.__iriosHold ) {
			return;
		}
		panel.style.transition = 'none';
		panel.style.opacity = '0';
		panel.__iriosHold = window.setTimeout( function () {
			releasePanel( panel );
		}, LIVE_HOLD_MS );
	}

	function releasePanel( panel ) {
		if ( ! panel.__iriosHold ) {
			return;
		}
		window.clearTimeout( panel.__iriosHold );
		panel.__iriosHold = null;
		panel.style.transition = 'opacity .15s ease-in';
		panel.style.opacity = '';
	}

	function renderLiveSearch( panel, query ) {
		var units = liveSearchUnits();
		if ( ! units || ! query || panel.getAttribute( 'data-irios-query' ) === query ) {
			releasePanel( panel );
			return;
		}
		panel.setAttribute( 'data-irios-query', query );
		auction( units, 'SEARCH_BAR', query ).then( function ( placements ) {
			if ( ! placements.length || suggestionQuery() !== query ) {
				return;
			}
			var template = panel.querySelector( SUGGESTION_ITEM_SELECTOR );
			if ( ! template || panel.querySelector( '.irios-sponsored' ) ) {
				return;
			}
			var product = nativeOf( placements[ 0 ].response ).product;
			var item = template.cloneNode( true );
			item.classList.add( 'irios-sponsored' );
			Array.prototype.forEach.call( item.querySelectorAll( 'a[href]' ), function ( a ) {
				a.setAttribute( 'href', product.clickUrl || a.getAttribute( 'href' ) );
			} );
			var img = item.querySelector( 'img' );
			if ( img && product.imageUrl ) {
				img.setAttribute( 'src', product.imageUrl );
				img.removeAttribute( 'srcset' );
				img.setAttribute( 'alt', product.name || '' );
			}
			var name = item.querySelector( '.name, .product-name, .suggestion-name' ) ||
				Array.prototype.find.call( item.querySelectorAll( '*' ), function ( el ) {
					return ! el.children.length && el.textContent.trim();
				} );
			if ( name ) {
				name.textContent = product.name || '';
			}
			template.parentNode.insertBefore( item, template );
			adInfo.addLabel( item, placements[ 0 ].response, TITLE_SELECTOR );
			adInfo.trackAd( item, placements[ 0 ].response, CART_LINK_SELECTOR, 'SEARCH_BAR' );
		} ).catch( function () {} ).then( function () {
			releasePanel( panel );
		} );
	}

	function watchLiveSearch() {
		if ( ! cfg.sponsored || typeof window.MutationObserver !== 'function' ) {
			return;
		}
		var timer = null;
		new window.MutationObserver( function () {
			var panel = document.querySelector( SUGGESTIONS_SELECTOR );
			if ( ! panel ) {
				return;
			}
			// New suggestions for a new text: hidden until its ad arrives (or LIVE_HOLD_MS)
			var typed = suggestionQuery();
			if ( typed && liveSearchUnits() && panel.getAttribute( 'data-irios-query' ) !== typed ) {
				holdPanel( panel );
			}
			window.clearTimeout( timer );
			timer = window.setTimeout( function () {
				var query = suggestionQuery();
				sfcc.onReady( function () {
					renderLiveSearch( panel, query );
				} );
			}, SEARCH_BAR_MS );
		} ).observe( document.body, { childList: true, subtree: true } );
	}

	// ---- Start ----------------------------------------------------------------------------------------------------

	function start() {
		if ( ( cfg.page && cfg.page.pageType ) === 'SEARCH' && cfg.sponsored && cfg.page.searchQuery ) {
			// irios-loader.js is large: fetched now, at the same time as the consent; the auction still waits for it
			loadLoader().catch( function () {} );
		}
		if ( ( cfg.page && cfg.page.pageType ) === 'SEARCH' ) {
			// Once consent (and with it the uids) is known: before that the auction would always go without them.
			// The results stay hidden meanwhile, under the same anti-flicker limit
			sfcc.onReady( renderSearchAds );
		} else {
			revealResults();
		}
		watchLiveSearch();
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', start );
	} else {
		start();
	}

	window.IriosSfccAds = {
		auction: auction,
		placeWinners: placeWinners,
		placeAt: placeAt,
		liveSearchUnits: liveSearchUnits,
		renderSearchAds: renderSearchAds,
		revealResults: revealResults
	};
}() );
