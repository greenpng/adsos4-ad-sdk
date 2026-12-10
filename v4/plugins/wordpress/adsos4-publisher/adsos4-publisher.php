<?php
/**
 * Plugin Name: AdsOS 4 Publisher
 * Plugin URI: https://adsos.example/plugins/wordpress
 * Description: Official AdsOS 4 publisher plugin providing Gutenberg blocks, [adsos4_zone] & [adsos_zone] shortcodes, automatic /ads.txt sync, and HMAC-signed strict-TLS first-party anti-adblock proxying.
 * Version: 4.14.0
 * Requires at least: 6.2
 * Requires PHP: 8.0
 * Author: AdsOS Operations
 * License: MIT
 * Text Domain: adsos4-publisher
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'ADSOS4_PUBLISHER_VERSION', '4.14.0' );
define( 'ADSOS4_OPTION_KEY', 'adsos4_publisher_settings' );
define( 'ADSOS4_ADS_TXT_OPTION', 'adsos4_publisher_ads_txt_cache' );

function adsos4_bundled_config(): array {
	$cfg_file = __DIR__ . '/adsos4-config.json';
	if ( ! file_exists( $cfg_file ) ) {
		return array();
	}
	$parsed = json_decode( (string) file_get_contents( $cfg_file ), true );
	return is_array( $parsed ) ? $parsed : array();
}

function adsos4_get_settings(): array {
	$defaults = array(
		'display_origin'       => '',
		'publisher_api_origin' => '',
		'site_id'              => '',
		'default_zone_id'      => '',
		'brand_id'             => '',
		'proxy_secret'         => '',
		'tracker_id'           => '',
		'tracker_secret'       => '',
		'locale'               => 'auto',
		'cmp_enabled'          => true,
		'cmp_mode'             => 'auto',
		'ads_txt_url'          => '',
		'anti_adblock_proxy'   => true,
		'zone_positions'       => array(
			'header'     => '',
			'in_content' => '',
			'footer'     => '',
		),
	);
	$saved    = get_option( ADSOS4_OPTION_KEY, array() );
	if ( ! is_array( $saved ) ) {
		$saved = array();
	}
	$merged = array_merge( $defaults, $saved );
	if ( '' === (string) $merged['proxy_secret'] ) {
		$bundled = adsos4_bundled_config();
		if ( ! empty( $bundled['proxy_secret'] ) ) {
			$merged['proxy_secret'] = (string) $bundled['proxy_secret'];
		}
	}
	return $merged;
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
	$sandbox  = isset( $attributes['sandbox'] ) ? (bool) $attributes['sandbox'] : true;
	$origin   = untrailingslashit( trim( (string) $settings['display_origin'] ) );
	if ( '' === $origin ) {
		return '';
	}
	$site_id     = sanitize_text_field( (string) $settings['site_id'] );
	$brand_id    = sanitize_text_field( (string) $settings['brand_id'] );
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

	$slot_id   = wp_unique_id( 'adsos-slot-' );
	$init_args = array(
		'endpoint'           => $endpoint,
		'zoneId'             => $zone_id,
		'siteId'             => $site_id,
		'publisherApiOrigin' => $pub_api,
		'locale'             => $locale,
		'cmpMode'            => $cmp_mode,
		'cmpEnabled'         => $cmp_enabled,
		'antiAdblockProxy'   => ! empty( $settings['anti_adblock_proxy'] ),
		'format'             => $format,
		'renderOptions'      => array( 'sandbox' => $sandbox ),
		'slot'               => '#' . $slot_id,
	);
	if ( '' !== $brand_id ) {
		$init_args['brandId'] = $brand_id;
	}
	$init_js = sprintf(
		'window.addEventListener("DOMContentLoaded",function(){' .
		'var cmpMode=%s,locale=%s,cfg=%s;' .
		'if(cmpMode!=="off"&&window.AdsosCMP){window.AdsosCMP.init({locale:locale,autoOpen:cmpMode==="modal"});}' .
		'if(window.AdsOS){cfg.consent=(window.AdsosCMP?window.AdsosCMP.getConsent():undefined);window.AdsOS.init(cfg);}' .
		'});',
		wp_json_encode( $cmp_mode ),
		wp_json_encode( $locale ),
		wp_json_encode( $init_args )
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
		'adsos4_zone'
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
add_shortcode( 'adsos4_zone', 'adsos4_shortcode_zone' );

function adsos4_inject_position_content( string $content ): string {
	if ( is_admin() || ! is_singular() || ! in_the_loop() || ! is_main_query() ) {
		return $content;
	}
	$settings = adsos4_get_settings();
	$pos      = is_array( $settings['zone_positions'] ?? null ) ? $settings['zone_positions'] : array();
	$zone_id  = sanitize_text_field( (string) ( $pos['in_content'] ?? '' ) );
	if ( '' === $zone_id ) {
		return $content;
	}
	return $content . adsos4_render_zone_block( array( 'zoneId' => $zone_id ) );
}
add_filter( 'the_content', 'adsos4_inject_position_content' );

function adsos4_inject_position_footer(): void {
	if ( is_admin() ) {
		return;
	}
	$settings = adsos4_get_settings();
	$pos      = is_array( $settings['zone_positions'] ?? null ) ? $settings['zone_positions'] : array();
	$zone_id  = sanitize_text_field( (string) ( $pos['footer'] ?? '' ) );
	if ( '' !== $zone_id ) {
		echo adsos4_render_zone_block( array( 'zoneId' => $zone_id, 'format' => 'sticky_bar', 'width' => 728, 'height' => 90 ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	}
}
add_action( 'wp_footer', 'adsos4_inject_position_footer' );

/**
 * Native WordPress Admin Settings Page.
 */
function adsos4_register_admin_settings(): void {
	register_setting(
		'adsos4_publisher_group',
		ADSOS4_OPTION_KEY,
		array(
			'sanitize_callback' => 'adsos4_sanitize_settings',
		)
	);
}
add_action( 'admin_init', 'adsos4_register_admin_settings' );

function adsos4_sanitize_settings( $input ): array {
	$raw = is_array( $input ) ? $input : array();
	$pos = is_array( $raw['zone_positions'] ?? null ) ? $raw['zone_positions'] : array();
	return array(
		'display_origin'       => esc_url_raw( trim( (string) ( $raw['display_origin'] ?? '' ) ) ),
		'publisher_api_origin' => esc_url_raw( trim( (string) ( $raw['publisher_api_origin'] ?? '' ) ) ),
		'brand_id'             => sanitize_text_field( (string) ( $raw['brand_id'] ?? '' ) ),
		'site_id'              => sanitize_text_field( (string) ( $raw['site_id'] ?? '' ) ),
		'default_zone_id'      => sanitize_text_field( (string) ( $raw['default_zone_id'] ?? '' ) ),
		'proxy_secret'         => sanitize_text_field( (string) ( $raw['proxy_secret'] ?? '' ) ),
		'locale'               => sanitize_text_field( (string) ( $raw['locale'] ?? 'auto' ) ),
		'cmp_enabled'          => ! empty( $raw['cmp_enabled'] ),
		'cmp_mode'             => sanitize_key( (string) ( $raw['cmp_mode'] ?? 'auto' ) ),
		'ads_txt_url'          => esc_url_raw( trim( (string) ( $raw['ads_txt_url'] ?? '' ) ) ),
		'anti_adblock_proxy'   => ! empty( $raw['anti_adblock_proxy'] ),
		'zone_positions'       => array(
			'header'     => sanitize_text_field( (string) ( $pos['header'] ?? '' ) ),
			'in_content' => sanitize_text_field( (string) ( $pos['in_content'] ?? '' ) ),
			'footer'     => sanitize_text_field( (string) ( $pos['footer'] ?? '' ) ),
		),
	);
}

function adsos4_add_admin_menu(): void {
	add_options_page(
		'AdsOS 4 Publisher',
		'AdsOS 4 Publisher',
		'manage_options',
		'adsos4-publisher',
		'adsos4_render_admin_page'
	);
}
add_action( 'admin_menu', 'adsos4_add_admin_menu' );

function adsos4_render_admin_page(): void {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$s   = adsos4_get_settings();
	$pos = is_array( $s['zone_positions'] ?? null ) ? $s['zone_positions'] : array();
	?>
	<div class="wrap">
		<h1>AdsOS 4 Publisher Settings</h1>
		<form method="post" action="options.php">
			<?php settings_fields( 'adsos4_publisher_group' ); ?>
			<table class="form-table" role="presentation">
				<tr><th><label for="adsos4_display_origin">Display Origin URL</label></th><td><input id="adsos4_display_origin" name="adsos4_publisher_settings[display_origin]" type="url" class="regular-text" value="<?php echo esc_attr( $s['display_origin'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_pub_origin">Publisher API Origin URL</label></th><td><input id="adsos4_pub_origin" name="adsos4_publisher_settings[publisher_api_origin]" type="url" class="regular-text" value="<?php echo esc_attr( $s['publisher_api_origin'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_brand_id">Brand ID (optional)</label></th><td><input id="adsos4_brand_id" name="adsos4_publisher_settings[brand_id]" type="text" class="regular-text" value="<?php echo esc_attr( $s['brand_id'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_site_id">Site ID</label></th><td><input id="adsos4_site_id" name="adsos4_publisher_settings[site_id]" type="text" class="regular-text" value="<?php echo esc_attr( $s['site_id'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_zone_id">Default Zone ID</label></th><td><input id="adsos4_zone_id" name="adsos4_publisher_settings[default_zone_id]" type="text" class="regular-text" value="<?php echo esc_attr( $s['default_zone_id'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_proxy_secret">Proxy HMAC Secret</label></th><td><input id="adsos4_proxy_secret" name="adsos4_publisher_settings[proxy_secret]" type="password" class="regular-text" value="<?php echo esc_attr( $s['proxy_secret'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_anti_adblock">Anti-Adblock First-Party Proxy</label></th><td><input id="adsos4_anti_adblock" name="adsos4_publisher_settings[anti_adblock_proxy]" type="checkbox" value="1" <?php checked( ! empty( $s['anti_adblock_proxy'] ) ); ?> /></td></tr>
				<tr><th><label for="adsos4_cmp_enabled">Built-In Privacy CMP</label></th><td><input id="adsos4_cmp_enabled" name="adsos4_publisher_settings[cmp_enabled]" type="checkbox" value="1" <?php checked( ! empty( $s['cmp_enabled'] ) ); ?> /></td></tr>
				<tr><th><label for="adsos4_locale">Locale</label></th><td><input id="adsos4_locale" name="adsos4_publisher_settings[locale]" type="text" value="<?php echo esc_attr( $s['locale'] ); ?>" /></td></tr>
				<tr><th><label for="adsos4_pos_content">In-Content Auto Zone ID</label></th><td><input id="adsos4_pos_content" name="adsos4_publisher_settings[zone_positions][in_content]" type="text" value="<?php echo esc_attr( (string) ( $pos['in_content'] ?? '' ) ); ?>" /></td></tr>
				<tr><th><label for="adsos4_pos_footer">Footer Sticky Zone ID</label></th><td><input id="adsos4_pos_footer" name="adsos4_publisher_settings[zone_positions][footer]" type="text" value="<?php echo esc_attr( (string) ( $pos['footer'] ?? '' ) ); ?>" /></td></tr>
			</table>
			<?php submit_button(); ?>
		</form>
	</div>
	<?php
}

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
	$headers = array( 'Accept' => 'text/plain' );
	if ( '' !== (string) $settings['brand_id'] ) {
		$headers['X-AdsOS-Brand-ID'] = sanitize_text_field( (string) $settings['brand_id'] );
	}
	$resp = wp_remote_get(
		$url,
		array(
			'timeout'     => 5,
			'redirection' => 2,
			'sslverify'   => true,
			'headers'     => $headers,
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
	if ( ! in_array( $norm_method, array( 'GET', 'POST', 'OPTIONS' ), true ) ) {
		return array();
	}
	$raw_path  = trim( $path );
	$qpos      = strpos( $raw_path, '?' );
	$path_only = false === $qpos ? $raw_path : substr( $raw_path, 0, $qpos );
	$query_str = false === $qpos ? '' : substr( $raw_path, $qpos + 1 );
	if ( false !== strpos( $path_only, '..' ) ) {
		return array();
	}
	$norm_path = '/' . ltrim( $path_only, '/' );
	$types     = array(
		'/v1/ad/request'              => 'application/json',
		'/v1/ad/url'                  => 'application/json',
		'/v1/bid'                     => 'application/json',
		'/v1/events'                  => 'application/json',
		'/v1/events/batch'            => 'application/json',
		'/v1/imp'                     => 'application/json',
		'/v1/view'                    => 'application/json',
		'/v1/click'                   => 'application/json',
		'/v1/track/click'             => 'application/json',
		'/v1/sdk/config'              => 'application/json',
		'/sdk/adsos.js'               => 'application/javascript; charset=utf-8',
		'/sdk/adsos-vast.js'          => 'application/javascript; charset=utf-8',
		'/sdk/adsos4-universal.js'    => 'application/javascript; charset=utf-8',
		'/sdk/adsos-rt.js'            => 'application/javascript; charset=utf-8',
		'/sdk/adsos-cmp.js'           => 'application/javascript; charset=utf-8',
		'/sdk/adsos-verify-wrapper.js' => 'application/javascript; charset=utf-8',
		'/v1/vast'                    => 'application/xml; charset=utf-8',
		'/v1/ad/vast'                 => 'application/xml; charset=utf-8',
		'/v1/reservations/release'    => 'application/json',
		'/v1/verification/events'     => 'application/json',
		'/v1/spc'                     => 'application/json',
		'/v1/why-this-ad'             => 'text/html; charset=utf-8',
		'/v1/public/ad-feedback'      => 'application/json',
		'/v1/public/cmp/receipt'      => 'application/json',
	);
	if ( ! isset( $types[ $norm_path ] ) ) {
		return array();
	}
	$req_uri = $norm_path . ( '' !== $query_str ? '?' . $query_str : '' );
	return array(
		'method'       => $norm_method,
		'path'         => $norm_path,
		'request_uri'  => $req_uri,
		'content_type' => $types[ $norm_path ],
	);
}

function adsos4_build_signed_proxy_headers( array $settings, string $method, string $request_uri ): array {
	$headers = array( 'Accept' => '*/*' );
	$brand   = trim( (string) ( $settings['brand_id'] ?? '' ) );
	if ( '' !== $brand ) {
		$headers['X-AdsOS-Brand-ID'] = sanitize_text_field( $brand );
	}
	if ( 'POST' === $method ) {
		$headers['Content-Type'] = 'application/json';
		$headers['Accept']       = 'application/json';
	}
	$fwd_for = isset( $_SERVER['REMOTE_ADDR'] ) ? trim( sanitize_text_field( (string) wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) ) : '';
	$fwd_ua  = isset( $_SERVER['HTTP_USER_AGENT'] ) ? substr( trim( sanitize_text_field( (string) wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) ), 0, 512 ) : '';
	$site_id = trim( sanitize_text_field( (string) ( $settings['site_id'] ?? '' ) ) );
	$ts      = (string) time();
	if ( '' !== $fwd_for ) {
		$headers['X-AdsOS-Forwarded-For'] = $fwd_for;
	}
	if ( '' !== $fwd_ua ) {
		$headers['X-AdsOS-Forwarded-UA'] = $fwd_ua;
		$headers['User-Agent']           = $fwd_ua;
	}
	$headers['X-AdsOS-Proxy-Site-ID']   = $site_id;
	$headers['X-AdsOS-Proxy-Timestamp'] = $ts;
	$secret                             = trim( (string) ( $settings['proxy_secret'] ?? '' ) );
	if ( '' !== $secret && '' !== $fwd_for ) {
		$canonical                          = $ts . "\n" . $site_id . "\n" . $fwd_for . "\n" . $fwd_ua . "\n" . strtoupper( $method ) . "\n" . $request_uri;
		$headers['X-AdsOS-Proxy-Signature'] = hash_hmac( 'sha256', $canonical, $secret );
	}
	return $headers;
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
	if ( 'OPTIONS' === $spec['method'] ) {
		return array(
			'status'       => 204,
			'content_type' => 'application/json',
			'body'         => '',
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
	$headers = adsos4_build_signed_proxy_headers( $settings, $spec['method'], $spec['request_uri'] );
	$args    = array(
		'method'      => $spec['method'],
		'timeout'     => 5,
		'redirection' => 0,
		'sslverify'   => true,
		'headers'     => $headers,
	);
	if ( 'POST' === $spec['method'] ) {
		$args['body'] = $raw_body;
	}
	$resp = wp_remote_request( $origin . $spec['request_uri'], $args );
	if ( is_wp_error( $resp ) ) {
		return array(
			'status'       => 502,
			'content_type' => 'application/json',
			'body'         => wp_json_encode( array( 'ok' => false, 'error' => 'upstream_error' ) ),
		);
	}
	$code   = (int) wp_remote_retrieve_response_code( $resp );
	$up_ct  = (string) wp_remote_retrieve_header( $resp, 'content-type' );
	return array(
		'status'       => $code > 0 ? $code : 200,
		'content_type' => '' !== $up_ct ? $up_ct : $spec['content_type'],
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
		if ( 204 !== $out['status'] ) {
			header( 'Content-Type: ' . $out['content_type'] );
			echo $out['body']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		}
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
			'methods'             => array( 'GET', 'POST', 'OPTIONS' ),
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
	$path  = '/' . ltrim( (string) $request->get_param( 'path' ), '/' );
	$query = isset( $_SERVER['QUERY_STRING'] ) ? (string) wp_unslash( $_SERVER['QUERY_STRING'] ) : '';
	if ( '' !== $query ) {
		$path .= '?' . $query;
	}
	$out = adsos4_execute_strict_proxy( $request->get_method(), $path, (string) $request->get_body() );
	if ( 204 === $out['status'] ) {
		status_header( 204 );
		exit;
	}
	if ( false !== strpos( $out['content_type'], 'javascript' ) || false !== strpos( $out['content_type'], 'xml' ) || false !== strpos( $out['content_type'], 'html' ) ) {
		status_header( $out['status'] );
		header( 'Content-Type: ' . $out['content_type'] );
		if ( false !== strpos( $out['content_type'], 'javascript' ) && 200 === $out['status'] ) {
			header( 'Cache-Control: public, max-age=300' );
		}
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
	$brand_id = sanitize_text_field( (string) $settings['brand_id'] );
	$headers  = array( 'Content-Type' => 'application/json' );
	if ( '' !== $brand_id ) {
		$headers['X-AdsOS-Brand-ID'] = $brand_id;
	}
	$visitor_id = '';
	if ( isset( $_COOKIE['adsos_vid'] ) ) {
		$visitor_id = sanitize_text_field( wp_unslash( (string) $_COOKIE['adsos_vid'] ) );
	}
	if ( '' === $visitor_id ) {
		$visitor_id = 'wc_order_' . (string) $order_id;
	}
	$rt_payload = array(
		'brand_id'   => $brand_id,
		'visitor_id' => $visitor_id,
		'event_type' => 'purchase',
		'order_id'   => (string) $order_id,
	);
	wp_remote_post(
		$origin . '/v1/retargeting/event',
		array(
			'timeout'     => 3,
			'redirection' => 0,
			'sslverify'   => true,
			'headers'     => $headers,
			'body'        => wp_json_encode( $rt_payload ),
		)
	);
	$click_id       = isset( $_COOKIE['adsos_click_id'] ) ? sanitize_text_field( wp_unslash( (string) $_COOKIE['adsos_click_id'] ) ) : '';
	$tracker_secret = trim( (string) $settings['tracker_secret'] );
	$tracker_id     = trim( (string) $settings['tracker_id'] );
	if ( '' !== $click_id && '' !== $tracker_secret && '' !== $tracker_id ) {
		$pb_headers                     = $headers;
		$pb_headers['X-Tracker-Secret'] = $tracker_secret;
		wp_remote_post(
			$origin . '/v1/s2s/postback',
			array(
				'timeout'     => 3,
				'redirection' => 0,
				'sslverify'   => true,
				'headers'     => $pb_headers,
				'body'        => wp_json_encode(
					array(
						'tracker_id' => $tracker_id,
						'click_id'   => $click_id,
						'tx_id'      => 'wc_' . (string) $order_id,
						'order_id'   => (string) $order_id,
						'event_type' => 'purchase',
					)
				),
			)
		);
	}
}
add_action( 'woocommerce_thankyou', 'adsos4_woo_conversion_hook' );
