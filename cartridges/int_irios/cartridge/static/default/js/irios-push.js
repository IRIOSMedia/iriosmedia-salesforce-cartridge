/*
 * IRIOS Media for Salesforce B2C Commerce (SFRA): push notifications.
 *
 * With consent, the shopper is invited to subscribe at the moment the settings say: after a purchase (the order
 * confirmation page) or after a number of pages of the visit. At most once per visit and, if the shopper did not
 * answer, not again until the configured days have passed. The subscription itself is done by the IRIOS loader
 * (render() of the push ad unit), once the service worker is registered: its render() waits for one.
 *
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
	var state = sfcc._internal.state;
	var adUser = sfcc._internal.adUser;
	var loadLoader = sfcc._internal.loadLoader;

	var PAGES_KEY = 'irios_push_pages'; // pages seen in this visit (sessionStorage)
	var VISIT_KEY = 'irios_push_visit'; // already tried in this visit (sessionStorage)
	var ASKED_KEY = 'irios_push_asked'; // when the shopper last said no (localStorage)
	var DAY_MS = 24 * 3600 * 1000;

	function stored( storage, key ) {
		try {
			return window[ storage ].getItem( key );
		} catch ( e ) {
			return null;
		}
	}

	function store( storage, key, value ) {
		try {
			window[ storage ].setItem( key, value );
		} catch ( e ) {
			// no storage: at most it is tried again
		}
	}

	function supported() {
		return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
	}

	/**
	 * Remembers that the shopper said no, so that they are not invited again until repeatDays have passed: "NO" in the
	 * IRIOS invitation, or the browser's own prompt, which the IRIOS loader opens with Notification.requestPermission()
	 * (after "YES", or straight away in Chrome when the ad unit asks for the native prompt only). A shopper who leaves
	 * without answering is invited again on the next visit. Once the permission is granted or blocked, the date no
	 * longer matters.
	 */
	function rememberAnswer() {
		var answered = function () {
			store( 'localStorage', ASKED_KEY, String( Date.now() ) );
		};
		var request = window.Notification.requestPermission;
		if ( typeof request === 'function' && ! request.__iriosAnswer ) {
			var asking = function () {
				answered();
				return request.apply( window.Notification, arguments );
			};
			asking.__iriosAnswer = true;
			try {
				window.Notification.requestPermission = asking;
			} catch ( e ) {
				// read-only: the "NO" of the invitation is still remembered
			}
		}
		if ( ! document.__iriosPushNo ) {
			document.__iriosPushNo = true;
			document.addEventListener( 'click', function ( event ) {
				var target = event.target;
				if ( target && target.closest && target.closest( '.push-notification-popup__button_no' ) ) {
					answered();
				}
			}, true );
		}
	}

	/** Counts this page and, if it is the moment, invites the shopper to subscribe. */
	function onPage() {
		var push = cfg.push;
		if ( ! push || ! push.serviceWorker || ! state.consent || ! supported() ) {
			return;
		}
		try {
			var pages = Number( stored( 'sessionStorage', PAGES_KEY ) || 0 ) + 1;
			store( 'sessionStorage', PAGES_KEY, String( pages ) );
			if ( window.Notification.permission === 'denied' || stored( 'sessionStorage', VISIT_KEY ) ) {
				return;
			}
			var asked = Number( stored( 'localStorage', ASKED_KEY ) || 0 );
			if ( window.Notification.permission === 'default' && Date.now() - asked < Number( push.repeatDays ) * DAY_MS ) {
				return;
			}
			// Not on a sensitive page (sensitive categories): the subscription carries the shopper's identifiers
			if ( cfg.page && cfg.page.sensitive ) {
				return;
			}
			var moment = push.trigger === 'after_pages'
				? pages >= Number( push.afterPages )
				: ( cfg.page && cfg.page.pageType ) === 'CONFIRMATION';
			if ( ! moment ) {
				return;
			}
			store( 'sessionStorage', VISIT_KEY, '1' );
			rememberAnswer();
			// Exactly as the IRIOS loader registers it (no scope: the directory of the path), so both are the same
			// registration and navigator.serviceWorker.ready resolves on this page
			navigator.serviceWorker.register( push.serviceWorker )
				.then( loadLoader )
				.then( function () {
					if ( ! window.IriosLoader || ! state.consent ) {
						return;
					}
					window.__iriosSfccPush = new window.IriosLoader( adInfo.assign( adUser(), {
						adUnits: [ { id: Number( push.id ), auth: push.auth, type: 'push' } ]
					} ) );
					// The IRIOS loader renders from a <script> (document.currentScript)
					var script = document.createElement( 'script' );
					script.text = 'window.__iriosSfccPush && window.__iriosSfccPush.render(' + Number( push.id ) + ');';
					document.body.appendChild( script );
				} )
				.catch( function () {} );
		} catch ( e ) {
			// never break the storefront
		}
	}

	/** Consent withdrawn: this browser's push subscription is cancelled. */
	function cancel() {
		if ( ! cfg.push || ! cfg.push.serviceWorker || ! ( 'serviceWorker' in navigator ) ) {
			return;
		}
		try {
			// The path of the service worker is always inside its own scope: its registration is found from any page
			navigator.serviceWorker.getRegistration( cfg.push.serviceWorker )
				.then( function ( registration ) {
					return registration && registration.pushManager.getSubscription();
				} )
				.then( function ( subscription ) {
					return subscription && subscription.unsubscribe();
				} )
				.catch( function () {} );
		} catch ( e ) {
			// never break the storefront
		}
	}

	var hadConsent = null;
	// The shopper may decide while on the page: subscribing or cancelling follows the answer (irios.js announces it)
	function onConsent() {
		if ( ! state.ready || state.consent === hadConsent ) {
			return;
		}
		hadConsent = state.consent;
		if ( state.consent ) {
			onPage();
		} else {
			cancel();
		}
	}
	window.addEventListener( 'irios:consent', onConsent );
	sfcc.onReady( onConsent );

	window.IriosSfccPush = { onPage: onPage, cancel: cancel, supported: supported, PAGES_KEY: PAGES_KEY, VISIT_KEY: VISIT_KEY, ASKED_KEY: ASKED_KEY };
}() );
