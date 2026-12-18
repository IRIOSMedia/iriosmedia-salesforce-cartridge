/*
 * IRIOS Media for Salesforce B2C Commerce (SFRA): storefront JS.
 *
 * Reads the configuration printed by the afterFooter hook (#irios-config: site settings and page context, no visitor
 * data, because SFRA caches whole pages) and asks Irios-Context for what depends on the visitor: consent and uids.
 * With consent it loads the IRIOS tracker; without it there is no tracker, no uids and no session (ads, when there
 * are, are contextual). Nothing here may break the storefront: every step is guarded.
 *
 * Sensitive pages (cfg.page.sensitive, set by the server for the merchant's sensitive categories, their products and,
 * if so configured, searches): no page-view or other event of the page is sent, ads are requested without
 * identifiers (as without consent) and the IRIOS tracker is not loaded for them. The product events the server
 * checked one by one (cart changes) are still sent.
 */
(function () {
	'use strict';

	var node = document.getElementById( 'irios-config' );
	if ( ! node || window.IriosSfcc ) {
		return;
	}
	var cfg;
	try {
		cfg = JSON.parse( node.textContent );
	} catch ( e ) {
		return;
	}

	/**
	 * Language of every banner, video and Sponsored Products auction, in the format irios-loader.js requires (es or
	 * es-ES): the site's (cfg.language, printed by the server from the request locale). es_ES or es-es are rewritten
	 * as es-ES and, if the region cannot be used, the language alone (es). null if there is no usable language: then
	 * the auction is skipped, since irios-loader.js would reject it.
	 *
	 * @returns {string|null} the language
	 */
	function auctionLanguage() {
		var format = /^[a-z]{2,3}(-[A-Z]{2,3})?$/;
		if ( typeof cfg.language !== 'string' ) {
			return null;
		}
		var parts = cfg.language.trim().split( /[-_]/ );
		var language = parts[ 0 ].toLowerCase();
		var tag = parts.length > 1 ? language + '-' + parts[ 1 ].toUpperCase() : language;
		if ( format.test( tag ) ) {
			return tag;
		}
		return format.test( language ) ? language : null;
	}

	var SESSION_KEY = 'irios_session_id';
	var DEDUP_MS = 2000;
	var state = { consent: false, uids: [], ready: false, trackerReady: false, queue: [], recent: {}, lastVariant: null };
	// The request for the context the <head> already started (templates/irios/head.isml), used by the first answer only
	var earlyContext = window.__iriosSfccContext && typeof window.__iriosSfccContext.then === 'function' ? window.__iriosSfccContext : null;
	var readyCallbacks = [];

	// ---- Context (consent and uids) ------------------------------------------------------------------------------

	function fetchContext() {
		// The first answer: the request the <head> already started, if there is one; a failed one is asked again
		var early = earlyContext;
		earlyContext = null;
		if ( early ) {
			return early.then( function ( context ) {
				return context || fetchContext();
			}, function () {
				return fetchContext();
			} );
		}
		if ( ! window.fetch || ! cfg.urls || ! cfg.urls.context ) {
			return Promise.resolve( { consent: cfg.consentMode === 'always', uids: [] } );
		}
		return window.fetch( cfg.urls.context, { credentials: 'same-origin', headers: { Accept: 'application/json' } } )
			.then( function ( r ) { return r.ok ? r.json() : { consent: false, uids: [] }; } )
			.catch( function () { return { consent: false, uids: [] }; } );
	}

	function refresh() {
		return fetchContext().then( function ( context ) {
			var consent = !! ( context && context.consent );
			state.uids = consent && Array.isArray( context.uids ) ? context.uids : [];
			if ( consent && ! state.consent ) {
				start();
			} else if ( ! consent && state.consent ) {
				stop();
			}
			state.consent = consent;
			var first = ! state.ready;
			state.ready = true;
			if ( ! consent ) {
				state.queue = []; // events of this page before knowing there is no consent: dropped
			} else if ( ! state.pageEventsSent ) {
				// The page's events once per page: on load, or when consent is given while on it
				state.pageEventsSent = true;
				pageEvents().forEach( function ( e ) { queue( e ); } );
			}
			flush();
			if ( first ) {
				readyCallbacks.splice( 0 ).forEach( function ( fn ) { safe( fn ); } );
			}
			// The other parts (ads, display, push) follow the answer without polling for it
			try {
				window.dispatchEvent( new window.CustomEvent( 'irios:consent', { detail: { consent: consent } } ) );
			} catch ( e ) {
				// no CustomEvent: they still get the first answer through onReady
			}
			return state;
		} );
	}

	function safe( fn ) {
		try {
			fn( state );
		} catch ( e ) {
			// never break the storefront
		}
	}

	// ---- Sensitive pages ------------------------------------------------------------------------------------------

	function sensitivePage() {
		return !! ( cfg.page && cfg.page.sensitive );
	}

	/** Whether ads of this IRIOS page type, on this page, go without identifiers (search box included). */
	function sensitiveAt( pageType ) {
		return sensitivePage() || ( cfg.sensitiveSearch === true && ( pageType === 'SEARCH' || pageType === 'SEARCH_BAR' ) );
	}

	// ---- IRIOS scripts -------------------------------------------------------------------------------------------

	var scripts = {};

	function loadScript( name ) {
		if ( ! scripts[ name ] ) {
			scripts[ name ] = new Promise( function ( resolve, reject ) {
				var s = document.createElement( 'script' );
				s.async = true;
				s.src = 'https://' + cfg.jsDomain + '/v1/' + name;
				s.onload = function () { resolve(); };
				s.onerror = function () {
					delete scripts[ name ];
					reject( new Error( name + ' not loaded' ) );
				};
				document.head.appendChild( s );
			} );
		}
		return scripts[ name ];
	}

	function loadLoader() {
		return window.IriosLoader ? Promise.resolve() : loadScript( 'irios-loader.js' );
	}

	function start() {
		if ( sensitivePage() && ! state.queue.length ) {
			return; // nothing of a sensitive page is tracked: the tracker only loads for an event the server checked
		}
		loadScript( 'irios-tracker.js' ).then( function () {
			state.trackerReady = !! window.IriosEvent;
			flush();
		} ).catch( function () {} );
	}

	/** How long the cookies wait for Irios-Revoke before they are cleared anyway. */
	var REVOKE_WAIT_MS = 3000;

	/**
	 * Tells the server that the shopper withdrew their consent (Irios-Revoke), so IRIOS Media erases this browser and
	 * the logged-in customer. The server reads the browser id from the irs1P cookie of this very request, never from
	 * a body, so this goes before the cookie is cleared. keepalive lets it finish if the shopper leaves the page.
	 *
	 * @returns {Promise} settled when the request is done (or could not be sent)
	 */
	function revoke() {
		var url = cfg.urls && cfg.urls.revoke;
		try {
			if ( url && window.fetch ) {
				return window.fetch( url, {
					method: 'POST',
					credentials: 'same-origin',
					keepalive: true,
					headers: { Accept: 'application/json' }
				} ).catch( function () {} );
			}
			if ( url && window.navigator && typeof window.navigator.sendBeacon === 'function' ) {
				window.navigator.sendBeacon( url );
			}
		} catch ( e ) {
			// never break the storefront
		}
		return Promise.resolve();
	}

	/**
	 * Consent withdrawn: nothing more is tracked from now on, the server records the withdrawal, and then the visitor
	 * is forgotten (IRIOS cookies and the session id).
	 */
	function stop() {
		state.uids = [];
		state.queue = [];
		state.trackerReady = false;
		try {
			window.sessionStorage.removeItem( SESSION_KEY );
		} catch ( e ) {
			// no storage
		}
		var forgotten = false;
		function forget() {
			if ( forgotten ) {
				return;
			}
			forgotten = true;
			[ 'irs1P', 'irsUserData' ].forEach( function ( name ) {
				document.cookie = name + '=; Max-Age=0; path=/';
			} );
		}
		setTimeout( forget, REVOKE_WAIT_MS );
		revoke().then( forget, forget );
	}

	// ---- Session id: one per browser tab -------------------------------------------------------------------------

	function uuid() {
		if ( window.crypto && typeof window.crypto.randomUUID === 'function' ) {
			return window.crypto.randomUUID();
		}
		return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace( /[xy]/g, function ( c ) {
			var r = Math.random() * 16 | 0;
			return ( c === 'x' ? r : ( r & 0x3 | 0x8 ) ).toString( 16 );
		} );
	}

	var pageSession = null;
	function sessionId() {
		try {
			var id = window.sessionStorage.getItem( SESSION_KEY );
			if ( ! id ) {
				id = uuid();
				window.sessionStorage.setItem( SESSION_KEY, id );
			}
			return id;
		} catch ( e ) {
			pageSession = pageSession || uuid();
			return pageSession;
		}
	}

	/**
	 * User part of every ad request: with consent, uids and session; without it, or on a sensitive page, contextual
	 * only.
	 *
	 * @param {string} [pageType] - IRIOS page type of the request, when it is not the page's own (the search box)
	 * @returns {Object} the user part
	 */
	function adUser( pageType ) {
		return state.consent && ! sensitiveAt( pageType )
			? { uids: state.uids, sessionId: sessionId(), consent: { gdpr: true } }
			: { uids: [], consent: { gdpr: false } };
	}

	// ---- Events ---------------------------------------------------------------------------------------------------

	function isDuplicate( event ) {
		var key = JSON.stringify( [ event.id, event.value, event.products ] );
		var now = Date.now();
		var last = state.recent[ key ];
		state.recent[ key ] = now;
		return last !== undefined && now - last < DEDUP_MS;
	}

	function send( event ) {
		if ( isDuplicate( event ) ) {
			return;
		}
		var payload = {};
		Object.keys( event ).forEach( function ( k ) { payload[ k ] = event[ k ]; } );
		payload.storeId = String( cfg.storeId ); // the IRIOS tracker requires it as text
		payload.sessionId = sessionId();
		payload.uids = state.uids;
		payload.consent = { gdpr: true }; // only sent with consent
		try {
			new window.IriosEvent( [ payload ] );
		} catch ( e ) {
			// never break the storefront
		}
	}

	function flush() {
		if ( ! state.consent || ! state.trackerReady ) {
			return;
		}
		state.queue.splice( 0 ).forEach( send );
	}

	/** Queues an event ({id, value} or {id, products}) until the tracker is loaded. Without consent, it is dropped. */
	function queue( event ) {
		if ( ! event || ! event.id || ( state.ready && ! state.consent ) ) {
			return;
		}
		state.queue.push( event );
		if ( state.ready && ! state.trackerReady ) {
			start(); // a sensitive page loads the tracker only now
		}
		flush();
	}

	/** An event of the storefront's own code: none on a sensitive page, and no search when searches are sensitive. */
	function track( event ) {
		if ( sensitivePage() || ( event && event.id === 'search' && cfg.sensitiveSearch === true ) ) {
			return;
		}
		queue( event );
	}

	/**
	 * Events of this page: page-view (not on a sensitive page), plus the ones the controllers set (product-view,
	 * search, cart-view…), which the server already left out or cut down when they were sensitive.
	 */
	function pageEvents() {
		var events = sensitivePage() ? [] : [ { id: 'page-view', value: window.location.pathname } ];
		( cfg.events || [] ).forEach( function ( e ) {
			if ( e && e.id === 'product-view' && e.products && e.products[ 0 ] ) {
				state.lastVariant = e.products[ 0 ].id;
			}
			events.push( e );
		} );
		return events;
	}

	/** SFRA product page: choosing a variant sends its product-view, unless it is the one already reported. */
	function onVariant( product ) {
		if ( sensitivePage() || ! product || product.productType !== 'variant' || ! product.id || product.id === state.lastVariant ) {
			return;
		}
		state.lastVariant = product.id;
		var sales = product.price && product.price.sales;
		var item = { id: String( product.id ), quantity: 1 };
		if ( sales && isFinite( Number( sales.value ) ) ) {
			item.price = Math.round( Number( sales.value ) * 100 ) / 100;
		}
		track( { id: 'product-view', products: [ item ] } );
	}

	/**
	 * Runs fn(jQuery) once SFRA's jQuery is there. This file and SFRA's main.js (which defines window.jQuery) are both
	 * deferred, and this one comes first in the page: when it runs, jQuery is not there yet. Deferred scripts all run
	 * before DOMContentLoaded, so it is there by then (load is a fallback). Without jQuery, nothing happens.
	 */
	function withJQuery( fn ) {
		var done = false;
		function run() {
			if ( done || ! window.jQuery ) {
				return;
			}
			done = true;
			try {
				fn( window.jQuery );
			} catch ( e ) {
				// never break the storefront
			}
		}
		run();
		if ( ! done && document.readyState !== 'complete' ) {
			document.addEventListener( 'DOMContentLoaded', run );
			window.addEventListener( 'load', run );
		}
	}

	withJQuery( function ( $ ) {
		// Cart changes (Cart-AddProduct, Cart-RemoveProductLineItem, Cart-UpdateQuantity): their JSON carries iriosEvents
		$( document ).ajaxSuccess( function ( event, xhr ) {
			var json = xhr && xhr.responseJSON;
			if ( json && Array.isArray( json.iriosEvents ) ) {
				// Checked by the server product by product: sent on a sensitive page too
				json.iriosEvents.forEach( function ( e ) { queue( e ); } );
			}
		} );
		$( document.body ).on( 'product:afterAttributeSelect', function ( e, response ) {
			onVariant( response && response.data && response.data.product );
		} );
	} );

	// ---- Consent changes -----------------------------------------------------------------------------------------

	/**
	 * For iriosConsentMode "external": the consent platform calls it when the shopper decides. Stores the
	 * irios_consent cookie (read by the server too, e.g. to keep the IRIOS uid on the order) and applies it.
	 */
	function setConsent( granted ) {
		if ( cfg.consentMode !== 'external' ) {
			return;
		}
		var secure = window.location.protocol === 'https:' ? '; Secure' : '';
		document.cookie = cfg.consentCookie + '=' + ( granted ? '1' : '0' ) + '; Max-Age=31536000; path=/; SameSite=Lax' + secure;
		refresh();
	}

	// SFRA tracking consent: its dialog posts the answer to ConsentTracking-SetConsent (SFRA 7+; SetSession before);
	// the answer is in the session, so it is read again from Irios-Context
	if ( cfg.consentMode === 'sfra' ) {
		withJQuery( function ( $ ) {
			$( document ).ajaxComplete( function ( event, xhr, options ) {
				if ( options && /ConsentTracking-Set(Consent|Session)/.test( options.url || '' ) ) {
					refresh();
				}
			} );
		} );
	}

	// Google Consent Mode v2 (iriosConsentMode "google_consent_mode"): the store's cookie banner sets it (gtag('consent',
	// 'default' | 'update', {...}), kept in window.dataLayer) and this script reads it. Yes = ad_storage granted and
	// neither ad_user_data nor ad_personalization denied (when the banner does not set those two, ad_storage decides).
	// Only an "update" (the shopper's answer) changes a stored answer: many banners set "denied" as the default on every
	// page before they apply the answer they kept, and that is not the shopper saying no. The answer goes to the
	// irios_consent cookie, as with an external consent platform, which the server reads too.
	var gcm = { layer: null, read: 0, defaults: {}, updates: {}, updated: false };
	var GCM_SIGNALS = [ 'ad_storage', 'ad_user_data', 'ad_personalization' ];

	/** A consent command of dataLayer (gtag pushes its arguments object; some banners push an array): [type, params]. */
	function consentCommand( entry ) {
		if ( ! entry || typeof entry !== 'object' || entry[ 0 ] !== 'consent' ) {
			return null;
		}
		var type = entry[ 1 ];
		var params = entry[ 2 ];
		return ( type === 'default' || type === 'update' ) && params && typeof params === 'object' ? [ type, params ] : null;
	}

	/**
	 * Reads the commands added since the last time; true if there was any. A default for some regions counts for
	 * everyone when it denies.
	 */
	function readConsentMode() {
		var layer = window.dataLayer;
		if ( ! Array.isArray( layer ) ) {
			return false;
		}
		if ( layer !== gcm.layer ) {
			gcm.layer = layer; // a new dataLayer (a script replaced it): read from its start
			gcm.read = 0;
		}
		var read = false;
		for ( ; gcm.read < layer.length; gcm.read++ ) {
			var command = consentCommand( layer[ gcm.read ] );
			if ( ! command ) {
				continue;
			}
			read = true;
			GCM_SIGNALS.forEach( function ( signal ) {
				var value = command[ 1 ][ signal ];
				if ( value !== 'granted' && value !== 'denied' ) {
					return;
				}
				if ( command[ 0 ] === 'update' ) {
					gcm.updates[ signal ] = value;
					gcm.updated = true;
				} else if ( gcm.defaults[ signal ] !== 'denied' ) {
					gcm.defaults[ signal ] = value;
				}
			} );
		}
		return read;
	}

	/** The answer of Google Consent Mode: true, false, or null while there is none. */
	function consentModeAnswer() {
		var merged = {};
		GCM_SIGNALS.forEach( function ( signal ) {
			merged[ signal ] = gcm.updates[ signal ] || gcm.defaults[ signal ];
		} );
		if ( ! merged.ad_storage ) {
			return null;
		}
		return merged.ad_storage === 'granted' && merged.ad_user_data !== 'denied' && merged.ad_personalization !== 'denied';
	}

	/** The answer stored in the irios_consent cookie ('1', '0'), or null. */
	function storedConsent() {
		var match = new RegExp( '(?:^|;\\s*)' + cfg.consentCookie + '=([^;]*)' ).exec( document.cookie );
		return match ? match[ 1 ] : null;
	}

	/**
	 * Applies what Google Consent Mode says, only when there are new consent commands: the shopper's answer (an
	 * update) always; a default only when it grants and there is no stored answer yet (a store whose default grants,
	 * outside the EU). Returns whether the answer changed.
	 *
	 * Only new commands: an answer this page already applied is never stored again. Another tab of the same browser
	 * may have stored a newer one since (the cookie is shared), and storing this page's old answer over it would make
	 * the two tabs undo each other forever, each time giving and withdrawing consent (and asking IRIOS Media to erase
	 * the shopper).
	 */
	function applyConsentMode() {
		if ( cfg.consentMode !== 'google_consent_mode' || ! readConsentMode() ) {
			return false;
		}
		var answer = consentModeAnswer();
		var stored = storedConsent();
		if ( answer === null || ( ! gcm.updated && ( answer === false || stored === '1' || stored === '0' ) ) ) {
			return false;
		}
		var value = answer ? '1' : '0';
		if ( stored === value ) {
			return false;
		}
		var secure = window.location.protocol === 'https:' ? '; Secure' : '';
		document.cookie = cfg.consentCookie + '=' + value + '; Max-Age=31536000; path=/; SameSite=Lax' + secure;
		return true;
	}

	if ( cfg.consentMode === 'google_consent_mode' ) {
		try {
			if ( applyConsentMode() ) {
				earlyContext = null; // the <head> asked with the answer from before: asked again
			}
		} catch ( e ) {
			// never break the store
		}
		// dataLayer.push is wrapped by Google's own scripts too: new commands are read every second. An answer stored by
		// another tab of the same browser is applied here too: the context is asked again
		var seenConsent;
		window.setInterval( function () {
			var changed = applyConsentMode();
			var stored = storedConsent();
			var elsewhere = seenConsent !== undefined && stored !== seenConsent;
			seenConsent = stored;
			if ( changed || elsewhere ) {
				refresh();
			}
		}, 1000 );
	}

	window.IriosSfcc = {
		setConsent: setConsent,
		/** Sends a custom event ({id, value} or {id, products}); only with consent, and not on a sensitive page */
		track: function ( event ) { track( event ); },
		/** Runs fn(state) once consent and uids are known */
		onReady: function ( fn ) {
			if ( state.ready ) {
				safe( fn );
			} else {
				readyCallbacks.push( fn );
			}
		},
		// Used by the other parts of this file (events, ads, display, push) and by the tests
		_internal: {
			cfg: cfg, state: state, adUser: adUser, sensitiveAt: sensitiveAt, loadLoader: loadLoader, sessionId: sessionId, refresh: refresh,
			auctionLanguage: auctionLanguage
		}
	};

	refresh();
}() );
