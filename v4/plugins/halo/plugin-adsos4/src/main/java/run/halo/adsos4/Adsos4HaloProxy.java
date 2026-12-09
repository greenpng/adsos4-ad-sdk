/* AdsOS 4.0 Halo 2.x Proxy & /ads.txt Handler (MIT License) */
package run.halo.adsos4;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.SSLContext;

// Reference strict-TLS WebFilter / RouterFunction implementation for /apis/adsos4.run/v1alpha1/proxy/{*path}.
public final class Adsos4HaloProxy {
  public static final String LICENSE = "MIT";
  public static final String PROXY_ROUTE = "/apis/adsos4.run/v1alpha1/proxy/{*path}";
  private static final Set<String> ALLOWED_METHODS = Set.of("GET", "POST", "OPTIONS");
  private static final Set<String> ALLOWED_PATHS = Set.of(
      "/v1/ad/request",
      "/v1/ad/url",
      "/v1/bid",
      "/v1/events",
      "/v1/events/batch",
      "/v1/imp",
      "/v1/view",
      "/v1/click",
      "/v1/track/click",
      "/v1/sdk/config",
      "/sdk/adsos.js",
      "/sdk/adsos-vast.js",
      "/sdk/adsos4-universal.js",
      "/sdk/adsos-rt.js",
      "/sdk/adsos-cmp.js",
      "/sdk/adsos-verify-wrapper.js",
      "/v1/vast",
      "/v1/ad/vast",
      "/v1/reservations/release",
      "/v1/verification/events",
      "/v1/spc",
      "/v1/why-this-ad",
      "/v1/public/ad-feedback",
      "/v1/public/cmp/receipt");

  public static String signProxyCanonical(
      String secret,
      String ts,
      String siteId,
      String forwardedFor,
      String forwardedUa,
      String method,
      String requestUri) throws Exception {
    String canonical = ts + "\n" + siteId + "\n" + forwardedFor + "\n" + forwardedUa + "\n" + method.toUpperCase() + "\n" + requestUri;
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8)));
  }

  public static HttpResponse<String> forward(String displayOrigin, String brandId, String method, String path, String body) throws Exception {
    return forwardSigned(displayOrigin, brandId, "", "", "", "", "", method, path, body);
  }

  public static HttpResponse<String> forwardSigned(
      String displayOrigin,
      String brandId,
      String proxySecret,
      String siteId,
      String forwardedFor,
      String forwardedUa,
      String timestampSec,
      String method,
      String pathAndQuery,
      String body) throws Exception {
    String normMethod = method == null ? "GET" : method.trim().toUpperCase();
    if (!ALLOWED_METHODS.contains(normMethod)) {
      throw new IllegalArgumentException("method_not_allowed");
    }
    String raw = pathAndQuery == null ? "" : pathAndQuery.trim();
    int qIdx = raw.indexOf('?');
    String cleanPath = qIdx >= 0 ? raw.substring(0, qIdx) : raw;
    String query = qIdx >= 0 ? raw.substring(qIdx + 1) : "";
    if (cleanPath.contains("..") || !ALLOWED_PATHS.contains(cleanPath)) {
      throw new IllegalArgumentException("forbidden_proxy_path");
    }
    String reqUri = cleanPath + (query.isEmpty() ? "" : "?" + query);
    HttpClient client = HttpClient.newBuilder()
        .sslContext(SSLContext.getDefault())
        .connectTimeout(Duration.ofSeconds(5))
        .build();
    String fwdFor = forwardedFor == null ? "" : forwardedFor.trim();
    String fwdUa = forwardedUa == null ? "" : forwardedUa.trim();
    if (fwdUa.length() > 512) {
      fwdUa = fwdUa.substring(0, 512);
    }
    String cleanSite = siteId == null ? "" : siteId.trim();
    String ts = (timestampSec == null || timestampSec.isEmpty()) ? String.valueOf(Instant.now().getEpochSecond()) : timestampSec.trim();
    HttpRequest.Builder req = HttpRequest.newBuilder()
        .uri(URI.create(displayOrigin.replaceAll("/+$", "") + reqUri))
        .timeout(Duration.ofSeconds(5))
        .header("X-AdsOS-Proxy-Site-ID", cleanSite)
        .header("X-AdsOS-Proxy-Timestamp", ts);
    if ("POST".equals(normMethod)) {
      req.header("Content-Type", "application/json");
    }
    if (brandId != null && !brandId.trim().isEmpty()) {
      req.header("X-AdsOS-Brand-ID", brandId.trim());
    }
    if (!fwdFor.isEmpty()) {
      req.header("X-AdsOS-Forwarded-For", fwdFor);
    }
    if (!fwdUa.isEmpty()) {
      req.header("X-AdsOS-Forwarded-UA", fwdUa);
      req.header("User-Agent", fwdUa);
    }
    if (proxySecret != null && !proxySecret.trim().isEmpty() && !fwdFor.isEmpty()) {
      req.header("X-AdsOS-Proxy-Signature", signProxyCanonical(proxySecret.trim(), ts, cleanSite, fwdFor, fwdUa, normMethod, reqUri));
    }
    if ("POST".equals(normMethod)) {
      req.POST(HttpRequest.BodyPublishers.ofString(body == null ? "" : body));
    } else if ("OPTIONS".equals(normMethod)) {
      req.method("OPTIONS", HttpRequest.BodyPublishers.noBody());
    } else {
      req.GET();
    }
    return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
  }

  public static String syncAdsTxt(String publisherApiOrigin, String displayOrigin, String brandId, String siteId) throws Exception {
    String base = (publisherApiOrigin != null && !publisherApiOrigin.isEmpty() ? publisherApiOrigin : displayOrigin);
    if (base == null || base.isEmpty() || siteId == null || siteId.isEmpty()) {
      return "";
    }
    HttpClient client = HttpClient.newBuilder()
        .sslContext(SSLContext.getDefault())
        .connectTimeout(Duration.ofSeconds(5))
        .build();
    String target = base.replaceAll("/+$", "") + "/v1/sites/" + URLEncoder.encode(siteId, StandardCharsets.UTF_8) + "/ads-txt";
    HttpRequest.Builder req = HttpRequest.newBuilder()
        .uri(URI.create(target))
        .timeout(Duration.ofSeconds(5))
        .header("Accept", "text/plain");
    if (brandId != null && !brandId.trim().isEmpty()) {
      req.header("X-AdsOS-Brand-ID", brandId.trim());
    }
    HttpResponse<String> resp = client.send(req.GET().build(), HttpResponse.BodyHandlers.ofString());
    return resp.statusCode() == 200 ? resp.body() : "";
  }
}
