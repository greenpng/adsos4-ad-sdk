/* AdsOS 4.0 Halo 2.x Proxy & /ads.txt Handler (MIT License) */
package run.halo.adsos4;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;
import javax.net.ssl.SSLContext;

// Reference strict-TLS WebFilter / HeadProcessor implementation bundled for Halo 2.x JAR builds.
public final class Adsos4HaloProxy {
  public static final String LICENSE = "MIT";
  private static final Set<String> ALLOWED_PATHS = Set.of(
      "/sdk/adsos.js",
      "/sdk/adsos-rt.js",
      "/sdk/adsos-cmp.js",
      "/sdk/adsos4-universal.js",
      "/v1/ad/request",
      "/v1/events/batch");

  public static HttpResponse<String> forward(String displayOrigin, String brandId, String method, String path, String body) throws Exception {
    if (!ALLOWED_PATHS.contains(path)) {
      throw new IllegalArgumentException("forbidden_proxy_path");
    }
    HttpClient client = HttpClient.newBuilder()
        .sslContext(SSLContext.getDefault())
        .connectTimeout(Duration.ofSeconds(5))
        .build();
    HttpRequest.Builder req = HttpRequest.newBuilder()
        .uri(URI.create(displayOrigin.replaceAll("/+$", "") + path))
        .timeout(Duration.ofSeconds(5))
        .header("Content-Type", "application/json")
        .header("X-AdsOS-Brand-ID", brandId == null || brandId.isEmpty() ? "br_default" : brandId);
    if ("POST".equalsIgnoreCase(method)) {
      req.POST(HttpRequest.BodyPublishers.ofString(body == null ? "" : body));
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
    HttpRequest req = HttpRequest.newBuilder()
        .uri(URI.create(target))
        .timeout(Duration.ofSeconds(5))
        .header("Accept", "text/plain")
        .header("X-AdsOS-Brand-ID", brandId == null || brandId.isEmpty() ? "br_default" : brandId)
        .GET()
        .build();
    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
    return resp.statusCode() == 200 ? resp.body() : "";
  }
}
