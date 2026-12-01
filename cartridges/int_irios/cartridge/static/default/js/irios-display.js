/*
 * IRIOS Media for Salesforce B2C Commerce (SFRA): Display placements (image and video banners).
 *
 * Each placement of the settings has a tag and, optionally, one of the automatic positions shared by every IRIOS
 * Media integration (the top, the inside, the end or the sidebar of a category listing, before the product description
 * or before the related products). A placement without a position is placed by hand in a template or in a Page
 * Designer component, with <div class="irios-banner" data-tag="…">: the home page and any landing page, always.
 *
 * All the placements of the page go in a single auction, and each banner is rendered by the IRIOS loader
 * (render() called from a <script> inside its slot). Nothing here may break the storefront: every step is guarded.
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
	var auctionLanguage = sfcc._internal.auctionLanguage;

	/** Desktop from this width (the IRIOS Media standard), mobile below it. */
	var DESKTOP_FROM = 768;

	function selector( name, fallback ) {
		var given = cfg.selectors && cfg.selectors[ name ];
		return typeof given === 'string' && given.trim() ? given : fallback;
	}

	var GRID_SELECTOR = selector( 'grid', '.product-grid, .search-result-items' );
	var ITEM_SELECTOR = selector( 'item', '.product-grid > div, .product[data-pid], .grid-tile' );
	var LISTING_CONTROLS_SELECTOR = selector( 'listingControls', '.search-nav, .grid-header, .show-more' );
	var SIDEBAR_SELECTOR = selector( 'sidebar', '.refinement-bar, .refinements, aside.sidebar' );
	var PRODUCT_TABS_SELECTOR = selector( 'productTabs', '.product-detail .description-and-detail, .product-detail .tabs, .description-and-detail' );
	var RELATED_SELECTOR = selector( 'related', '.recommendations, .product-detail .einstein-carousel, .product-slider' );

	/** Whether a placement is for the device this page is shown on. */
	function forThisDevice( device ) {
		if ( ! device || device === 'all' ) {
			return true;
		}
		return ( window.innerWidth >= DESKTOP_FROM ) === ( device === 'desktop' );
	}

	function grid() {
		return Array.prototype.find.call( document.querySelectorAll( GRID_SELECTOR ), function ( el ) {
			return ! el.closest( '.recommendations, .einstein-carousel, footer, header' );
		} ) || null;
	}

	/**
	 * A spot inside the listing after its Nth product (cfg.displayInGridAfter): a full-width child of the grid, so
	 * the banner does not take a product's place.
	 *
	 * @returns {Object|null} {parent, before}
	 */
	function inGridTarget() {
		var listing = grid();
		if ( ! listing ) {
			return null;
		}
		var products = Array.prototype.filter.call( listing.children, function ( child ) {
			return child.matches( ITEM_SELECTOR ) && ! child.classList.contains( 'irios-banner-grid-item' );
		} );
		var after = products[ Math.min( Number( cfg.displayInGridAfter ) || 6, products.length ) - 1 ];
		if ( ! after || after === products[ products.length - 1 ] ) {
			return null; // fewer products than N: there is no "inside" the listing
		}
		var item = document.createElement( listing.tagName === 'UL' || listing.tagName === 'OL' ? 'li' : 'div' );
		item.className = 'irios-banner-grid-item';
		item.style.cssText = 'grid-column:1/-1;width:100%;flex:0 0 100%;max-width:100%;float:none;clear:both;margin:1em 0;list-style:none;';
		listing.insertBefore( item, after.nextSibling );
		return { parent: item, before: null };
	}

	/**
	 * Where an automatic position goes on this page.
	 *
	 * @param {string} position - one of the shared catalog of positions
	 * @returns {Object|null} {parent, before}
	 */
	function target( position ) {
		if ( position === 'category_sidebar' ) {
			// At the end of the sidebar, below the filters: they stay where the shopper expects them
			var sidebar = document.querySelector( SIDEBAR_SELECTOR );
			return sidebar ? { parent: sidebar, before: null } : null;
		}
		if ( position === 'category_before_products' ) {
			// Right above the grid, after the result count and the sorting: the opposite of category_after_products
			var first = grid();
			return first && first.parentNode ? { parent: first.parentNode, before: first } : null;
		}
		if ( position === 'category_in_grid' ) {
			return inGridTarget();
		}
		if ( position === 'category_after_products' ) {
			var listing = grid();
			var after = listing;
			while ( after && after.nextElementSibling && after.nextElementSibling.matches( LISTING_CONTROLS_SELECTOR ) ) {
				after = after.nextElementSibling;
			}
			return after && after.parentNode ? { parent: after.parentNode, before: after.nextSibling } : null;
		}
		if ( position === 'product_before_description' ) {
			var tabs = document.querySelector( PRODUCT_TABS_SELECTOR );
			return tabs && tabs.parentNode ? { parent: tabs.parentNode, before: tabs } : null;
		}
		if ( position === 'product_before_related' ) {
			var related = document.querySelector( RELATED_SELECTOR );
			return related && related.parentNode ? { parent: related.parentNode, before: related } : null;
		}
		return null;
	}

	/** An empty slot, centred and spaced from the content, with the label above the creative. */
	function slotFor( placement ) {
		var slot = document.createElement( 'div' );
		slot.className = 'irios-banner';
		slot.setAttribute( 'data-tag', placement.tag );
		slot.setAttribute( 'data-ad-unit', String( placement.id ) );
		slot.setAttribute( 'data-auth', placement.auth );
		slot.setAttribute( 'data-type', placement.type || 'banner' );
		slot.style.cssText = 'display:flex;flex-direction:column;align-items:center;clear:both;margin:1.5em 0;';
		return slot;
	}

	/** The placements of the settings, by tag. */
	function byTag() {
		var map = {};
		( cfg.display || [] ).forEach( function ( placement ) {
			map[ placement.tag ] = placement;
		} );
		return map;
	}

	/**
	 * The slots of this page: the automatic ones, created where they go, and the ones a template or a Page Designer
	 * component placed by hand (<div class="irios-banner" data-tag="…">), completed with their ad unit.
	 *
	 * @returns {Element[]} slots ready for the auction
	 */
	/**
	 * Category positions only on a category page and product positions only on a product page (the home page has none:
	 * it is placed by hand), as in the other integrations: SFRA's search results use the same grid and sidebar as a category, but they are not one.
	 *
	 * @param {string} position - the placement's automatic position
	 * @param {string} pageType - IRIOS page type of this page
	 * @returns {boolean} whether the position exists on this page
	 */
	function onThisPage( position, pageType ) {
		if ( position.indexOf( 'category_' ) === 0 ) {
			return pageType === 'CATEGORY';
		}
		if ( position.indexOf( 'product_' ) === 0 ) {
			return pageType === 'PRODUCT_DETAIL';
		}
		return false;
	}

	function slots() {
		var placements = byTag();
		var out = [];
		var pageType = ( cfg.page || {} ).pageType;
		( cfg.display || [] ).forEach( function ( placement ) {
			if ( ! placement.position || ! forThisDevice( placement.device ) || ! onThisPage( placement.position, pageType ) ) {
				return;
			}
			var where = target( placement.position );
			if ( ! where ) {
				return; // the position does not exist on this page: no banner
			}
			var slot = slotFor( placement );
			where.parent.insertBefore( slot, where.before );
			out.push( slot );
		} );
		Array.prototype.forEach.call( document.querySelectorAll( '.irios-banner[data-tag]:not([data-ad-unit])' ), function ( slot ) {
			var placement = placements[ ( slot.getAttribute( 'data-tag' ) || '' ).toLowerCase() ];
			if ( ! placement || ! forThisDevice( placement.device ) ) {
				slot.parentNode.removeChild( slot );
				return;
			}
			slot.setAttribute( 'data-ad-unit', String( placement.id ) );
			slot.setAttribute( 'data-auth', placement.auth );
			slot.setAttribute( 'data-type', placement.type || 'banner' );
			slot.style.display = 'flex';
			slot.style.flexDirection = 'column';
			slot.style.alignItems = 'center';
			out.push( slot );
		} );
		return out;
	}

	/**
	 * The IRIOS page context of the banners' auction: the page type, the site's language and what that type requires
	 * (the search or the category path). Null when the page has no type, there is no valid language or the page lacks
	 * what its type requires: then nothing is requested, the same rule as in every IRIOS Media integration.
	 *
	 * @param {Element[]} list - the slots of the page
	 * @returns {Object|null} the context
	 */
	function bannerPage( list ) {
		var page = cfg.page || {};
		var pageType = page.pageType;
		if ( ! pageType ) {
			// A page the cartridge does not classify: the type the banner itself was given, if any
			list.some( function ( slot ) {
				pageType = slot.getAttribute( 'data-page-type' ) || '';
				return !! pageType;
			} );
		}
		// irios-loader.js rejects a banner or video auction without a valid language: without one, no auction
		var language = auctionLanguage();
		if ( ! pageType || ! language ) {
			return null;
		}
		var context = { pageType: pageType, language: language };
		if ( pageType === 'SEARCH' || pageType === 'SEARCH_BAR' ) {
			context.searchQuery = String( page.searchQuery || '' ).trim().slice( 0, 255 );
			if ( ! context.searchQuery ) {
				return null;
			}
		} else if ( pageType === 'CATEGORY' || pageType === 'PRODUCT_DETAIL' ) {
			context.category = page.category || [];
			if ( ! context.category.length ) {
				return null;
			}
		}
		return context;
	}

	function renderBanners() {
		var list = slots().filter( function ( slot ) {
			return ! slot.hasAttribute( 'data-irios-rendered' );
		} );
		if ( ! list.length ) {
			return;
		}
		var context = bannerPage( list );
		if ( ! context ) {
			return; // no IRIOS page type or language for this page: no auction (the slots stay empty)
		}
		var units = {};
		list.forEach( function ( slot ) {
			slot.setAttribute( 'data-irios-rendered', '1' );
			units[ slot.getAttribute( 'data-ad-unit' ) ] = {
				auth: slot.getAttribute( 'data-auth' ),
				// The IRIOS ad unit type tells the loader whether to render an image or a video player
				type: slot.getAttribute( 'data-type' ) === 'video' ? 'video' : 'banner'
			};
		} );
		loadLoader().then( function () {
			window.__iriosSfccBanners = new window.IriosLoader( adInfo.assign( adUser( context.pageType ), context, {
				adUnits: Object.keys( units ).map( function ( id ) {
					return { id: Number( id ), auth: units[ id ].auth, type: units[ id ].type };
				} )
			} ) );
			list.forEach( function ( slot ) {
				// The IRIOS loader renders into the parent of document.currentScript
				var script = document.createElement( 'script' );
				script.text = 'window.__iriosSfccBanners && window.__iriosSfccBanners.render(' + Number( slot.getAttribute( 'data-ad-unit' ) ) + ');';
				slot.appendChild( script );
				labelBanner( slot );
			} );
		} ).catch( function () {} );
	}

	/**
	 * The label with its «About this ad», above the slot and only if IRIOS returned an ad. The creative itself is
	 * rendered by the loader in an iframe; getAds() is the same auction, with the advertiser's data.
	 *
	 * @param {Element} slot - the banner's slot
	 */
	function labelBanner( slot ) {
		var loader = window.__iriosSfccBanners;
		if ( ! loader || typeof loader.getAds !== 'function' ) {
			return;
		}
		loader.getAds( Number( slot.getAttribute( 'data-ad-unit' ) ) ).then( function ( ads ) {
			if ( ! ads || ! ads.length || slot.querySelector( '.irios-sponsored-label' ) ) {
				return;
			}
			var label = document.createElement( 'span' );
			label.className = 'irios-sponsored-label';
			label.textContent = ( cfg.sponsored && cfg.sponsored.label ) || ( cfg.adInfo && cfg.adInfo.sponsored ) || 'Sponsored';
			label.style.cssText = 'display:block;white-space:nowrap;text-align:right;font-size:11px;opacity:0.7;margin:0 0 0.25em;box-sizing:border-box;align-self:center;max-width:100%;';
			var creative = ads[ 0 ].banner || ads[ 0 ].video || {};
			if ( Number( creative.width ) ) {
				label.style.width = Number( creative.width ) + 'px'; // until the creative is rendered
			}
			label.appendChild( adInfo.adInfoButton( ads[ 0 ] ) );
			slot.insertBefore( label, slot.firstChild );
			fitLabelToCreative( slot, label );
		}, function () {} );
	}

	/**
	 * The loader renders the creative at its own size (728×90 is 728 px wide) and does not shrink it. Where the theme
	 * leaves less room than that (a narrow content column, a padded card), the creative is scaled down to the room there
	 * is, never up, and the height it no longer takes is given back below it. The label takes the width the creative is
	 * shown at, so it sits at its top-right corner. Both follow the room when the window is resized.
	 *
	 * @param {Element} slot - the banner's slot
	 * @param {Element} label - its label
	 */
	function fitLabelToCreative( slot, label ) {
		var box = null;
		var fit = function () {
			box = box || Array.prototype.find.call( slot.children, function ( el ) {
				return el !== label && el.tagName !== 'SCRIPT' && el.offsetWidth > 0;
			} );
			if ( ! box ) {
				return false;
			}
			// Layout sizes: a transform does not change them. scrollWidth if the theme caps the box and the ad overflows it
			var natural = Math.max( box.offsetWidth, box.scrollWidth );
			var room = slot.clientWidth;
			var scale = room > 0 && natural > room ? room / natural : 1;
			// Scaled from its left edge, from the slot's left edge: it then fills the slot exactly, whether the slot centres
			// it (automatic positions) or not
			box.style.alignSelf = scale < 1 ? 'flex-start' : '';
			box.style.transformOrigin = scale < 1 ? 'top left' : '';
			box.style.transform = scale < 1 ? 'scale(' + scale + ')' : '';
			box.style.marginBottom = scale < 1 ? -Math.round( box.offsetHeight * ( 1 - scale ) ) + 'px' : '';
			label.style.width = Math.round( natural * scale ) + 'px';
			if ( window.ResizeObserver && ! slot.__iriosResize ) {
				slot.__iriosResize = new window.ResizeObserver( fit );
				slot.__iriosResize.observe( slot );
				slot.__iriosResize.observe( box );
			}
			return true;
		};
		if ( fit() || ! window.MutationObserver ) {
			return;
		}
		var observer = new window.MutationObserver( function () {
			if ( fit() ) {
				observer.disconnect();
			}
		} );
		observer.observe( slot, { childList: true, subtree: true } );
		window.setTimeout( function () {
			observer.disconnect();
		}, 10000 );
	}

	/**
	 * Whether this page will run a Display auction (an automatic position of its type, or a slot placed by hand with a
	 * placement for this device), without placing anything: then irios-loader.js is fetched at once, while consent is
	 * being read, instead of after it.
	 *
	 * @returns {boolean} whether there will be banners to request
	 */
	function pageHasDisplay() {
		var placements = byTag();
		var pageType = ( cfg.page || {} ).pageType;
		return ( cfg.display || [] ).some( function ( placement ) {
			return !! placement.position && forThisDevice( placement.device ) && onThisPage( placement.position, pageType );
		} ) || Array.prototype.some.call( document.querySelectorAll( '.irios-banner[data-tag]:not([data-ad-unit])' ), function ( slot ) {
			var placement = placements[ ( slot.getAttribute( 'data-tag' ) || '' ).toLowerCase() ];
			return !! placement && forThisDevice( placement.device );
		} );
	}

	function start() {
		try {
			if ( pageHasDisplay() ) {
				// irios-loader.js is large: fetched now, at the same time as the consent; the auction still waits for it
				loadLoader().catch( function () {} );
			}
		} catch ( e ) {
			// never break the storefront
		}
		if ( ( cfg.display || [] ).length ) {
			// Once consent (and with it the uids) is known: before that the auction would always go without them
			sfcc.onReady( renderBanners );
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', start );
	} else {
		start();
	}

	window.IriosSfccDisplay = {
		renderBanners: renderBanners,
		bannerPage: bannerPage,
		forThisDevice: forThisDevice,
		pageHasDisplay: pageHasDisplay,
		target: target,
		slots: slots
	};
}() );
