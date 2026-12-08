<?php
/**
 * Plugin Name: AdsOS 4 Publisher
 * Plugin URI: https://adsos.example/plugins/wordpress
 * Description: Official AdsOS 4 publisher plugin providing Gutenberg blocks, [adsos_zone] shortcodes, automatic /ads.txt sync, and strict-TLS first-party anti-adblock proxying.
 * Version: 4.0.0
 * Requires at least: 6.2
 * Requires PHP: 8.0
 * Author: AdsOS Operations
 * License: MIT
 * Text Domain: adsos4-publisher
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'ADSOS4_PUBLISHER_VERSION', '4.0.0' );
define( 'ADSOS4_OPTION_KEY', 'adsos4_publisher_settings' );
define( 'ADSOS4_ADS_TXT_OPTION', 'adsos4_publisher_ads_txt_cache' );

function adsos4_get_settings(): array {
	$defaults = array(
		'display_origin'       => '',
		'publisher_api_origin' => '',
		'site_id'              => '',
		'default_zone_id'      => '',
		'brand_id'             => 'br_default',
		'locale'               => 'auto',
		'cmp_enabled'          => true,
		'cmp_mode'             => 'auto',
		'ads_txt_url'          => '',
		'anti_adblock_proxy'   => true,
	);
	$saved    = get_option( ADSOS4_OPTION_KEY, array() );
	if ( ! is_array( $saved ) ) {
		$saved = array();
	}
	return array_merge( $defaults, $saved );
}

function adsos4_register_assets_and_block(): void {
	$settings = adsos4_get_settings();
	$origin   = untrailingslashit( trim( (string) $settings['display_origin'] ) );
	if ( '' !== $origin ) {
		$sdk_src = ! empty( $settings['anti_adblock_proxy'] )
			? rest_url( 'adsos4/v1/proxy/sdk/adsos.js' )
			: $origin . '/sdk/adsos.js';
		wp_register_script( 'adsos4-websdk', esc_url_raw( $sdk_src ), array(), ADSOS4_PUBLISHER_VERSION, true );
		if ( ! empty( $settings['cmp_enabled'] ) && 'off' !== (string) $settings['cmp_mode'] ) {
			$cmp_src = ! empty( $settings['anti_adblock_proxy'] )
				? rest_url( 'adsos4/v1/proxy/sdk/adsos-cmp.js' )
				: $origin . '/sdk/adsos-cmp.js';
			wp_register_script( 'adsos4-cmp', esc_url_raw( $cmp_src ), array(), ADSOS4_PUBLISHER_VERSION, true );
		}
	}
	register_block_type(
		__DIR__ . '/block.json',
		array(
			'render_callback' => 'adsos4_render_zone_block',
		)
	);
}
add_action( 'init', 'adsos4_register_assets_and_block' );

function adsos4_render_zone_block( array $attributes = array(), string $content = '' ): string {
	$settings = adsos4_get_settings();
	$zone_id  = '';
	if ( ! empty( $attributes['zoneId'] ) ) {
		$zone_id = sanitize_text_field( (string) $attributes['zoneId'] );
	} elseif ( ! empty( $attributes['id'] ) ) {
		$zone_id = sanitize_text_field( (string) $attributes['id'] );
	} elseif ( ! empty( $settings['default_zone_id'] ) ) {
		$zone_id = sanitize_text_field( (string) $settings['default_zone_id'] );
	}
	if ( '' === $zone_id ) {
		return '';
	}
	$width    = isset( $attributes['width'] ) ? absint( $attributes['width'] ) : 300;
	$height   = isset( $attributes['height'] ) ? absint( $attributes['height'] ) : 250;
	$format   = isset( $attributes['format'] ) ? sanitize_key( (string) $attributes['format'] ) : 'banner';
	$origin   = untrailingslashit( trim( (string) $settings['display_origin'] ) );
	if ( '' === $origin ) {
		return '';
	}
	$site_id     = sanitize_text_field( (string) $settings['site_id'] );
	$brand_id    = sanitize_text_field( (string) ( $settings['brand_id'] ?: 'br_default' ) );
	$locale      = sanitize_text_field( (string) ( $settings['locale'] ?: 'auto' ) );
	$cmp_enabled = ! empty( $settings['cmp_enabled'] );
	$cmp_mode    = $cmp_enabled ? sanitize_key( (string) ( $settings['cmp_mode'] ?: 'auto' ) ) : 'off';
	$pub_api     = untrailingslashit( trim( (string) $settings['publisher_api_origin'] ) );
	// Note: AdsOS.init appends /v1/ad/request & /v1/events/batch to endpoint,
	// so /wp-json/adsos4/v1/proxy resolves to /wp-json/adsos4/v1/proxy/v1/ad/request.
	$endpoint = ! empty( $settings['anti_adblock_proxy'] ) ? untrailingslashit( rest_url( 'adsos4/v1/proxy' ) ) : $origin;
	if ( 'off' !== $cmp_mode ) {
		wp_enqueue_script( 'adsos4-cmp' );
	}
	wp_enqueue_script( 'adsos4-websdk' );

	$slot_id = wp_unique_id( 'adsos-slot-' );
	$init_js = sprintf(
		'window.addEventListener("DOMContentLoaded",function(){' .
		'var cmpMode=%s,locale=%s;' .
		'if(cmpMode!=="off"&&window.AdsosCMP){window.AdsosCMP.init({locale:locale,autoOpen:cmpMode==="modal"});}' .
		'if(window.AdsOS){window.AdsOS.init({endpoint:%s,brandId:%s,zoneId:%s,siteId:%s,publisherApiOrigin:%s,locale:locale,cmpMode:cmpMode,cmpEnabled:%s,antiAdblockProxy:%s,consent:(window.AdsosCMP?window.AdsosCMP.getConsent():undefined),slot:%s});}' .
		'});',
		wp_json_encode( $cmp_mode ),
		wp_json_encode( $locale ),
		wp_json_encode( $endpoint ),
		wp_json_encode( $brand_id ),
		wp_json_encode( $zone_id ),
		wp_json_encode( $site_id ),
		wp_json_encode( $pub_api ),
		wp_json_encode( $cmp_enabled ),
		wp_json_encode( ! empty( $settings['anti_adblock_proxy'] ) ),
		wp_json_encode( '#' . $slot_id )
	);
	wp_add_inline_script( 'adsos4-websdk', $init_js );

	return sprintf(
		'<div id="%s" class="adsos4-zone" data-brand="%s" data-zone="%s" data-site="%s" data-locale="%s" data-cmp="%s" data-format="%s" style="width:%dpx;min-height:%dpx;aspect-ratio:%d/%d;"></div>',
		esc_attr( $slot_id ),
		esc_attr( $brand_id ),
		esc_attr( $zone_id ),
		esc_attr( $site_id ),
		esc_attr( $locale ),
		esc_attr( $cmp_mode ),
		esc_attr( $format ),
		max( 1, $width ),
		max( 1, $height ),
		max( 1, $width ),
		max( 1, $height )
	);
}

function adsos4_shortcode_zone( $atts ): string {
	$parsed  = shortcode_atts(
		array(
			'id'     => '',
			'zone'   => '',
			'width'  => 300,
			'height' => 250,
			'format' => 'banner',
		),
		$atts,
		'adsos_zone'
	);
	$zone_id = '' !== trim( (string) $parsed['id'] ) ? $parsed['id'] : $parsed['zone'];
	return adsos4_render_zone_block(
		array(
			'zoneId' => $zone_id,
			'width'  => (int) $parsed['width'],
			'height' => (int) $parsed['height'],
			'format' => $parsed['format'],
		)
	);
}
add_shortcode( 'adsos_zone', 'adsos4_shortcode_zone' );

/**
 * Sync /ads.txt from Publisher API (/v1/sites/{site_id}/ads-txt) using strict TLS verification.
 */
function adsos4_sync_ads_txt(): string {
	$settings = adsos4_get_settings();
	$url      = trim( (string) $settings['ads_txt_url'] );
	$site_id  = trim( (string) $settings['site_id'] );
	if ( '' === $url && '' !== $site_id ) {
		$pub_api = untrailingslashit( trim( (string) ( $settings['publisher_api_origin'] ?: $settings['display_origin'] ) ) );
		if ( '' !== $pub_api ) {
			$url = $pub_api . '/v1/sites/' . rawurlencode( $site_id ) . '/ads-txt';
		}
	}
	if ( '' === $url ) {
		return (string) get_option( ADSOS4_ADS_TXT_OPTION, '' );
	}
	$resp = wp_remote_get(
		$url,
		array(
			'timeout'     => 5,
			'redirection' => 2,
			'sslverify'   => true,
			'headers'     => array( 'Accept' => 'text/plain' ),
		)
	);
	if ( is_wp_error( $resp ) || 200 !== wp_remote_retrieve_response_code( $resp ) ) {
		return (string) get_option( ADSOS4_ADS_TXT_OPTION, '' );
	}
	$body = sanitize_textarea_field( wp_remote_retrieve_body( $resp ) );
	if ( '' !== $body ) {
		update_option( ADSOS4_ADS_TXT_OPTION, $body, false );
	}
	return $body;
}
add_action( 'adsos4_hourly_ads_txt_sync', 'adsos4_sync_ads_txt' );

function adsos4_allowed_proxy_spec( string $method, string $path ): array {
	$norm_method = strtoupper( trim( $method ) );
	$norm_path   = '/' . ltrim( strtok( trim( $path ), '?' ), '/' );
	$allowlist   = array(
		'POST /v1/ad/request'         => array( 'method' => 'POST', 'path' => '/v1/ad/request', 'content_type' => 'application/json' ),
		'POST /v1/events/batch'       => array( 'method' => 'POST', 'path' => '/v1/events/batch', 'content_type' => 'application/json' ),
		'GET /sdk/adsos.js'           => array( 'method' => 'GET', 'path' => '/sdk/adsos.js', 'content_type' => 'application/javascript; charset=utf-8' ),
		'GET /sdk/adsos-cmp.js'       => array( 'method' => 'GET', 'path' => '/sdk/adsos-cmp.js', 'content_type' => 'application/javascript; charset=utf-8' ),
		'GET /sdk/adsos4-universal.js' => array( 'method' => 'GET', 'path' => '/sdk/adsos4-universal.js', 'content_type' => 'application/javascript; charset=utf-8' ),
		'GET /sdk/adsos-rt.js'        => array( 'method' => 'GET', 'path' => '/sdk/adsos-rt.js', 'content_type' => 'application/javascript; charset=utf-8' ),
	);
	$key = $norm_method . ' ' . $norm_path;
	return $allowlist[ $key ] ?? array();
}

function adsos4_execute_strict_proxy( string $method, string $path, string $raw_body = '' ): array {
	$spec = adsos4_allowed_proxy_spec( $method, $path );
	if ( empty( $spec ) ) {
		return array(
			'status'       => 403,
			'content_type' => 'application/json',
			'body'         => wp_json_encode( array( 'ok' => false, 'error' => 'forbidden_proxy_path' ) ),
		);
	}
	$settings = adsos4_get_settings();
	$origin   = untrailingslashit( trim( (string) $settings['display_origin'] ) );
	if ( '' === $origin || empty( $settings['anti_adblock_proxy'] ) ) {
		return array(
			'status'       => 503,
			'content_type' => 'application/json',
			'body'         => wp_json_encode( array( 'ok' => false, 'error' => 'proxy_unconfigured' ) ),
		);
	}
	$headers = array( 'Accept' => '*/*' );
	if ( ! empty( $settings['brand_id'] ) ) {
		$headers['X-AdsOS-Brand-ID'] = sanitize_text_field( (string) $settings['brand_id'] );
	}
	if ( 'POST' === $spec['method'] ) {
		$headers['Content-Type'] = 'application/json';
		$headers['Accept']       = 'application/json';
	}
	if ( isset( $_SERVER['HTTP_USER_AGENT'] ) ) {
		$headers['User-Agent'] = sanitize_text_field( (string) wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) );
	}
	if ( isset( $_SERVER['REMOTE_ADDR'] ) ) {
		$headers['X-Forwarded-For'] = sanitize_text_field( (string) wp_unslash( $_SERVER['REMOTE_ADDR'] ) );
	}
	$args = array(
		'timeout'     => 5,
		'redirection' => 0,
		'sslverify'   => true,
		'headers'     => $headers,
	);
	if ( 'POST' === $spec['method'] ) {
		$args['body'] = $raw_body;
		$resp         = wp_remote_post( $origin . $spec['path'], $args );
	} else {
		$resp = wp_remote_get( $origin . $spec['path'], $args );
	}
	if ( is_wp_error( $resp ) ) {
		return array(
			'status'       => 502,
			'content_type' => 'application/json',
			'body'         => wp_json_encode( array( 'ok' => false, 'error' => 'upstream_error' ) ),
		);
	}
	$code = (int) wp_remote_retrieve_response_code( $resp );
	return array(
		'status'       => $code > 0 ? $code : 200,
		'content_type' => $spec['content_type'],
		'body'         => (string) wp_remote_retrieve_body( $resp ),
	);
}

function adsos4_handle_public_requests(): void {
	if ( isset( $_GET['adsos_proxy'] ) && '1' === (string) wp_unslash( $_GET['adsos_proxy'] ) ) {
		$path   = isset( $_GET['path'] ) ? (string) wp_unslash( $_GET['path'] ) : '';
		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( (string) wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) : 'GET';
		$raw    = 'POST' === $method ? (string) file_get_contents( 'php://input' ) : '';
		$out    = adsos4_execute_strict_proxy( $method, $path, $raw );
		status_header( $out['status'] );
		header( 'Content-Type: ' . $out['content_type'] );
		echo $out['body']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		exit;
	}
	if ( isset( $_SERVER['REQUEST_URI'] ) && '/ads.txt' === strtok( (string) wp_unslash( $_SERVER['REQUEST_URI'] ), '?' ) ) {
		$content = (string) get_option( ADSOS4_ADS_TXT_OPTION, '' );
		if ( '' === $content ) {
			$content = adsos4_sync_ads_txt();
		}
		status_header( 200 );
		header( 'Content-Type: text/plain; charset=utf-8' );
		echo $content; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		exit;
	}
}
add_action( 'parse_request', 'adsos4_handle_public_requests', 1 );

/**
 * First-party anti-adblock REST proxy endpoints (/wp-json/adsos4/v1/proxy/*) using strict allowlist and sslverify=true.
 */
function adsos4_register_rest_routes(): void {
	register_rest_route(
		'adsos4/v1',
		'/proxy/(?P<path>.+)',
		array(
			'methods'             => array( 'GET', 'POST' ),
			'callback'            => 'adsos4_rest_proxy_handler',
			'permission_callback' => '__return_true',
		)
	);
	register_rest_route(
		'adsos4/v1',
		'/ad-request',
		array(
			'methods'             => 'POST',
			'callback'            => 'adsos4_proxy_ad_request',
			'permission_callback' => '__return_true',
		)
	);
	register_rest_route(
		'adsos4/v1',
		'/events-batch',
		array(
			'methods'             => 'POST',
			'callback'            => 'adsos4_proxy_events_batch',
			'permission_callback' => '__return_true',
		)
	);
	register_rest_route(
		'adsos4/v1',
		'/sdk.js',
		array(
			'methods'             => 'GET',
			'callback'            => 'adsos4_proxy_sdk_js',
			'permission_callback' => '__return_true',
		)
	);
}
add_action( 'rest_api_init', 'adsos4_register_rest_routes' );

function adsos4_rest_proxy_handler( WP_REST_Request $request ) {
	$path = '/' . ltrim( (string) $request->get_param( 'path' ), '/' );
	$out  = adsos4_execute_strict_proxy( $request->get_method(), $path, (string) $request->get_body() );
	if ( false !== strpos( $out['content_type'], 'javascript' ) && 200 === $out['status'] ) {
		status_header( 200 );
		header( 'Content-Type: application/javascript; charset=utf-8' );
		header( 'Cache-Control: public, max-age=300' );
		echo $out['body']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		exit;
	}
	$decoded = json_decode( $out['body'], true );
	return new WP_REST_Response( null !== $decoded ? $decoded : $out['body'], $out['status'] );
}

function adsos4_proxy_ad_request( WP_REST_Request $request ) {
	$out     = adsos4_execute_strict_proxy( 'POST', '/v1/ad/request', (string) $request->get_body() );
	$decoded = json_decode( $out['body'], true );
	return new WP_REST_Response( null !== $decoded ? $decoded : $out['body'], $out['status'] );
}

function adsos4_proxy_events_batch( WP_REST_Request $request ) {
	$out     = adsos4_execute_strict_proxy( 'POST', '/v1/events/batch', (string) $request->get_body() );
	$decoded = json_decode( $out['body'], true );
	return new WP_REST_Response( null !== $decoded ? $decoded : $out['body'], $out['status'] );
}

function adsos4_proxy_sdk_js(): void {
	$out = adsos4_execute_strict_proxy( 'GET', '/sdk/adsos.js' );
	status_header( $out['status'] );
	header( 'Content-Type: ' . $out['content_type'] );
	echo $out['body']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	exit;
}

function adsos4_activate(): void {
	if ( ! wp_next_scheduled( 'adsos4_hourly_ads_txt_sync' ) ) {
		wp_schedule_event( time(), 'hourly', 'adsos4_hourly_ads_txt_sync' );
	}
}
register_activation_hook( __FILE__, 'adsos4_activate' );

function adsos4_deactivate(): void {
	wp_clear_scheduled_hook( 'adsos4_hourly_ads_txt_sync' );
}
register_deactivation_hook( __FILE__, 'adsos4_deactivate' );

function adsos4_i18n_packs(): array {
	$file = __DIR__ . '/i18n/packs.json';
	if ( ! file_exists( $file ) ) {
		return array();
	}
	$raw = json_decode( (string) file_get_contents( $file ), true );
	return is_array( $raw ) ? $raw : array();
}

function adsos4_woo_conversion_hook( $order_id ): void {
	$settings = adsos4_get_settings();
	$origin   = untrailingslashit( trim( (string) $settings['display_origin'] ) );
	if ( '' === $origin ) {
		return;
	}
	wp_remote_post(
		$origin . '/v1/events/batch',
		array(
			'timeout'     => 3,
			'redirection' => 0,
			'sslverify'   => true,
			'headers'     => array(
				'Content-Type'     => 'application/json',
				'X-AdsOS-Brand-ID' => sanitize_text_field( (string) ( $settings['brand_id'] ?: 'br_default' ) ),
			),
			'body'        => wp_json_encode( array( 'order_id' => (string) $order_id, 'event' => 'purchase' ) ),
		)
	);
}
add_action( 'woocommerce_thankyou', 'adsos4_woo_conversion_hook' );
