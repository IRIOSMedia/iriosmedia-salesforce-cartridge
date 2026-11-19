/*
 * IRIOS Media for Salesforce B2C Commerce (SFRA): the "Sponsored" label, «About this ad» (DSA, art. 26.1) and the
 * tracking of each ad (load, viewability and click).
 *
 * Shared by the Sponsored Products of the search and by the Display placements. Nothing here may break the
 * storefront: every step is guarded.
 */
(function () {
	'use strict';

	var sfcc = window.IriosSfcc;
	if ( ! sfcc || ! sfcc._internal ) {
		return;
	}
	var cfg = sfcc._internal.cfg;
	var adUser = sfcc._internal.adUser;

	/** Criteria that use information about the person: in that case the shopper is told how to change it. */
	var PROFILING = [ 'CUSTOM_PARAM', 'SEGMENT', 'ADVERTISER_AUDIENCE' ];

	function texts() {
		return cfg.adInfo || {};
	}

	function escape( text ) {
		var div = document.createElement( 'div' );
		div.textContent = text === null || text === undefined ? '' : String( text );
		return div.innerHTML;
	}

	/** Creative of a product ad: "native" in the documented API, "nativee" with older loaders. */
	function nativeOf( ad ) {
		return ad ? ad.native || ad.nativee : null;
	}

	/**
	 * ⓘ button next to the ad label. It may end up inside the product link or the element with the click tracking,
	 * so it handles the click on its own node and stops it (no navigation and no ad click counted).
	 */
	function adInfoButton( response ) {
		var t = texts();
		var button = document.createElement( 'span' );
		button.className = 'irios-ad-info';
		button.setAttribute( 'role', 'button' );
		button.setAttribute( 'tabindex', '0' );
		button.setAttribute( 'aria-label', t.button || 'Information about this ad' );
		button.title = t.button || '';
		button.style.cssText = 'display:inline-flex;vertical-align:middle;margin-left:0.3em;cursor:pointer;';
		button.innerHTML =
			'<svg width="1.1em" height="1.1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
			'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01" stroke-linecap="round"/></svg>';
		var open = function ( event ) {
			event.preventDefault();
			event.stopPropagation();
			showAdInfo( response );
		};
		button.addEventListener( 'click', open );
		button.addEventListener( 'keydown', function ( event ) {
			if ( event.key === 'Enter' || event.key === ' ' ) {
				open( event );
			}
		} );
		return button;
	}

	function showAdInfo( response ) {
		var t = texts();
		var reasons = t.reasons || {};
		var types = ( response && Array.isArray( response.targetingTypes ) ? response.targetingTypes : [] )
			.filter( function ( type, i, all ) {
				return reasons[ type ] && all.indexOf( type ) === i;
			} );
		// DSA art. 26.1: on whose behalf the ad is shown (the brand) and who paid for it; they can differ
		var brand = ( response && ( response.brandName || response.advertiserName ) ) || t.unknown || '';
		var payer = ( response && ( response.advertiserName || response.brandName ) ) || t.unknown || '';
		var profiling = types.some( function ( type ) {
			return PROFILING.indexOf( type ) !== -1;
		} );
		var overlay = document.createElement( 'div' );
		overlay.className = 'irios-ad-info-overlay';
		overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
		overlay.innerHTML =
			'<div role="dialog" aria-modal="true" aria-labelledby="irios-ad-info-title" style="background:#fff;color:#222;max-width:480px;width:100%;border-radius:12px;padding:24px;position:relative;font-size:15px;line-height:1.55;box-shadow:0 10px 40px rgba(0,0,0,.25)">' +
			'<button type="button" data-close aria-label="' + escape( t.ok ) + '" style="position:absolute;top:12px;right:12px;background:none;border:0;font-size:24px;line-height:1;cursor:pointer;color:#333">×</button>' +
			'<h2 id="irios-ad-info-title" style="margin:0 0 14px;font-size:20px">' + escape( t.title ) + '</h2>' +
			'<p style="margin:0"><strong>' + escape( t.why ) + '</strong><br>' + escape( t.because ) + '</p>' +
			'<ul style="margin:4px 0 0;padding-left:1.2em">' +
			( types.length ? types.map( function ( type ) {
				return '<li>' + escape( reasons[ type ] ) + '</li>';
			} ).join( '' ) : '<li>' + escape( t.noTargeting ) + '</li>' ) +
			'</ul>' +
			( profiling ? '<p style="margin:8px 0 0;opacity:.8">' + escape( t.profiling ) + ' ' +
				( t.privacyUrl ? '<a href="' + escape( t.privacyUrl ) + '">' + escape( t.privacy ) + '</a>' : escape( t.privacy ) ) + '.</p>' : '' ) +
			'<p style="margin:16px 0 0"><strong>' + escape( t.advertiser ) + '</strong></p>' +
			'<ul style="margin:4px 0 0;padding-left:1.2em"><li>' + escape( t.name ) + ': <strong>' + escape( brand ) + '</strong></li>' +
			'<li>' + escape( t.payer ) + ': <strong>' + escape( payer ) + '</strong></li></ul>' +
			'<div style="text-align:right;margin-top:20px"><button type="button" data-close class="btn btn-primary" style="cursor:pointer">' + escape( t.ok ) + '</button></div>' +
			'</div>';
		var previous = document.activeElement;
		var onKey = function ( event ) {
			if ( event.key === 'Escape' ) {
				close();
			}
		};
		var close = function () {
			if ( overlay.parentNode ) {
				overlay.parentNode.removeChild( overlay );
			}
			document.removeEventListener( 'keydown', onKey, true );
			if ( previous && previous.focus ) {
				previous.focus();
			}
		};
		overlay.addEventListener( 'click', function ( event ) {
			if ( event.target === overlay || ( event.target.closest && event.target.closest( '[data-close]' ) ) ) {
				close();
			}
		} );
		document.addEventListener( 'keydown', onKey, true );
		document.body.appendChild( overlay );
		var ok = overlay.querySelector( 'button.btn[data-close]' );
		if ( ok ) {
			ok.focus();
		}
	}

	/** "Sponsored ⓘ" above the tile's name, with the storefront's own alignment, colour and size. */
	function addLabel( item, response, titleSelector ) {
		var label = document.createElement( 'span' );
		label.className = 'irios-sponsored-label';
		label.textContent = ( cfg.sponsored && cfg.sponsored.label ) || texts().sponsored || 'Sponsored';
		label.appendChild( adInfoButton( response ) );
		label.style.cssText = 'display:block;white-space:nowrap;font-size:0.75em;opacity:0.7;margin:0.25em 0;';
		var title = titleSelector ? item.querySelector( titleSelector ) : null;
		if ( title && title.parentNode ) {
			var style = window.getComputedStyle( title );
			label.style.textAlign = style.textAlign || '';
			label.style.color = style.color || '';
			label.style.fontSize = Math.max( 11, parseFloat( style.fontSize ) * 0.75 ) + 'px';
			title.parentNode.insertBefore( label, title );
		} else {
			item.insertBefore( label, item.firstChild );
		}
		return label;
	}

	/**
	 * Load, viewability and click of an ad. The click is tracked on the links that go to the product page: the
	 * tracker turns a tracked click into a navigation, and SFRA's "Add to cart" must keep working.
	 *
	 * @param {Element} item - the ad on the page
	 * @param {Object} response - the IRIOS ad response
	 * @param {string} cartSelector - links that must not count as an ad click
	 * @param {string} [pageType] - IRIOS page type of the ad when it is not the page's own (the search box): on a
	 *     sensitive one, the tracking goes without identifiers
	 */
	function trackAd( item, response, cartSelector, pageType ) {
		var creative = nativeOf( response ) || response || {};
		var urls = creative.trackingUrls || {};
		if ( typeof window.IriosTracker !== 'function' ) {
			return;
		}
		var user = adUser( pageType );
		var units = [ assign( {}, user, {
			element: item,
			'tracking-load': urls.loadTrackingUrl,
			'tracking-view': urls.viewTrackingUrl,
			loadUrls: urls.loadTrackingUrl,
			viewUrls: urls.viewTrackingUrl
		} ) ];
		if ( urls.clickTrackingUrl ) {
			Array.prototype.forEach.call( item.querySelectorAll( 'a[href]' ), function ( link ) {
				if ( ! cartSelector || ! link.matches( cartSelector ) ) {
					units.push( assign( {}, user, {
						element: link,
						'tracking-click': urls.clickTrackingUrl,
						clickUrls: urls.clickTrackingUrl
					} ) );
				}
			} );
		}
		try {
			new window.IriosTracker( units ); // eslint-disable-line no-new
		} catch ( e ) {
			// never break the storefront
		}
	}

	/** Object.assign is not in every browser SFRA supports. */
	function assign( target ) {
		Array.prototype.slice.call( arguments, 1 ).forEach( function ( source ) {
			Object.keys( source || {} ).forEach( function ( key ) {
				target[ key ] = source[ key ];
			} );
		} );
		return target;
	}

	window.IriosSfccAdInfo = {
		addLabel: addLabel,
		adInfoButton: adInfoButton,
		showAdInfo: showAdInfo,
		trackAd: trackAd,
		nativeOf: nativeOf,
		assign: assign,
		PROFILING: PROFILING
	};
}() );
