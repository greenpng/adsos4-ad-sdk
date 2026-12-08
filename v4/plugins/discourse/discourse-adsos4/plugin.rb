# frozen_string_literal: true
# name: discourse-adsos4
# about: AdsOS 4.0 Discourse Publisher Plugin (10-language CMP, multi-brand, strict-TLS proxy, /ads.txt sync)
# version: 4.10.0
# authors: AdsOS Operations
# license: MIT

enabled_site_setting :adsos4_enabled

after_initialize do
  module ::Adsos4Discourse
    PLUGIN_NAME = 'discourse-adsos4'
    LICENSE = 'MIT'
    ALLOWED_PROXY_PATHS = %w[
      /sdk/adsos.js
      /sdk/adsos-rt.js
      /sdk/adsos-cmp.js
      /sdk/adsos4-universal.js
      /v1/ad/request
      /v1/events/batch
    ].freeze

    def self.settings_snapshot
      default_zone = SiteSetting.adsos4_default_zone_id.presence || SiteSetting.adsos4_zone_id.to_s
      {
        brand_id: SiteSetting.adsos4_brand_id.presence || 'br_default',
        site_id: SiteSetting.adsos4_site_id.to_s,
        default_zone_id: default_zone,
        display_origin: SiteSetting.adsos4_display_origin.to_s.sub(%r{/+$}, ''),
        publisher_api_origin: SiteSetting.adsos4_publisher_api_origin.to_s.sub(%r{/+$}, ''),
        locale: SiteSetting.adsos4_locale.presence || 'auto',
        cmp_enabled: SiteSetting.adsos4_cmp_enabled,
        anti_adblock_proxy: SiteSetting.adsos4_anti_adblock_proxy
      }
    end

    class Engine < ::Rails::Engine
      engine_name PLUGIN_NAME
      isolate_namespace Adsos4Discourse
    end

    class ProxyController < ::ApplicationController
      requires_plugin PLUGIN_NAME
      skip_before_action :verify_authenticity_token, only: [:proxy]

      def proxy
        unless SiteSetting.adsos4_anti_adblock_proxy
          return render json: { ok: false, error: 'proxy_disabled' }, status: 403
        end
        path = '/' + params[:proxy_path].to_s.sub(%r{^/+}, '')
        unless ALLOWED_PROXY_PATHS.include?(path)
          return render json: { ok: false, error: 'forbidden_proxy_path' }, status: 403
        end
        origin = SiteSetting.adsos4_display_origin.to_s.sub(%r{/+$}, '')
        uri = URI.parse(origin + path)
        http = Net::HTTP.new(uri.host, uri.port)
        http.use_ssl = true
        http.verify_mode = OpenSSL::SSL::VERIFY_PEER
        req = request.post? ? Net::HTTP::Post.new(uri.request_uri) : Net::HTTP::Get.new(uri.request_uri)
        req['Content-Type'] = 'application/json'
        req['X-AdsOS-Brand-ID'] = SiteSetting.adsos4_brand_id.presence || 'br_default'
        req.body = request.raw_post if request.post?
        resp = http.request(req)
        render plain: resp.body, status: resp.code.to_i
      end

      def ads_txt
        origin = (SiteSetting.adsos4_publisher_api_origin.presence || SiteSetting.adsos4_display_origin).to_s.sub(%r{/+$}, '')
        site_id = SiteSetting.adsos4_site_id.to_s
        uri = URI.parse("#{origin}/v1/sites/#{ERB::Util.url_encode(site_id)}/ads-txt")
        http = Net::HTTP.new(uri.host, uri.port)
        http.use_ssl = true
        http.verify_mode = OpenSSL::SSL::VERIFY_PEER
        req = Net::HTTP::Get.new(uri.request_uri)
        req['Accept'] = 'text/plain'
        req['X-AdsOS-Brand-ID'] = SiteSetting.adsos4_brand_id.presence || 'br_default'
        resp = http.request(req)
        render plain: resp.body, content_type: 'text/plain', status: resp.code.to_i
      end
    end
  end

  Adsos4Discourse::Engine.routes.draw do
    match '/proxy/*proxy_path' => 'proxy#proxy', via: %i[get post]
    get '/ads.txt' => 'proxy#ads_txt'
  end

  Discourse::Application.routes.append do
    mount ::Adsos4Discourse::Engine, at: '/adsos4'
  end
end
