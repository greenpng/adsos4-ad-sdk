#if canImport(UIKit) && canImport(WebKit)
import UIKit
import WebKit

/// AdsOS 4.0 iOS lifecycle-aware banner container view.
/// Renders ad creatives inside a sandboxed WKWebView, emits signed impression/viewability
/// beacons through /v1/events/batch, validates click landing targets fail-closed, and
/// releases unrendered budget reservations via /v1/reservations/release on teardown.
public final class AdsosBannerView: UIView, WKNavigationDelegate {
    private let client: AdsosClient
    private let webView: WKWebView
    private var activeDecision: AdsosClient.Decision?
    private var rendered = false
    private var foreground = true
    private var viewabilityTimer: Timer?

    public var onFilled: ((AdsosClient.Decision) -> Void)?
    public var onNoFill: (() -> Void)?
    public var onError: ((Error) -> Void)?
    public var onOpenURL: ((URL) -> Void)?

    public init(client: AdsosClient, frame: CGRect = .zero) {
        self.client = client
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        self.webView = WKWebView(frame: .zero, configuration: config)
        super.init(frame: frame)
        self.webView.navigationDelegate = self
        self.webView.scrollView.isScrollEnabled = false
        self.webView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(self.webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: topAnchor),
            webView.bottomAnchor.constraint(equalTo: bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: trailingAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    public func onForeground() {
        foreground = true
        client.onForeground()
    }

    public func onBackground() {
        foreground = false
        client.onBackground()
        viewabilityTimer?.invalidate()
        viewabilityTimer = nil
    }

    public func load(_ input: AdsosClient.AdInput) {
        rendered = false
        viewabilityTimer?.invalidate()
        viewabilityTimer = nil
        Task { [weak self] in
            guard let self else { return }
            do {
                let result = try await self.client.requestAd(input)
                await MainActor.run {
                    switch result {
                    case .noFill:
                        self.activeDecision = nil
                        self.onNoFill?()
                    case .filled(let decision):
                        self.activeDecision = decision
                        self.renderDecision(decision)
                        self.onFilled?(decision)
                    }
                }
            } catch {
                await MainActor.run {
                    self.onError?(error)
                }
            }
        }
    }

    private func renderDecision(_ decision: AdsosClient.Decision) {
        let html = decision.html ?? ""
        let safeDoc = """
        <!DOCTYPE html><html><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'">
        <style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body>\(html)</body></html>
        """
        webView.loadHTMLString(safeDoc, baseURL: nil)
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let decision = activeDecision, !rendered else { return }
        rendered = true
        Task { [weak self] in
            guard let self else { return }
            _ = try? await self.client.trackImpression(decision, rendered: true)
            _ = try? await self.client.trackViewability(decision, visibleRatioBps: 10000, continuousVisibleMs: 0, pageVisible: self.foreground)
        }
        viewabilityTimer = Timer.scheduledTimer(withTimeInterval: 1.05, repeats: false) { [weak self] _ in
            guard let self, self.foreground, let current = self.activeDecision else { return }
            Task {
                _ = try? await self.client.trackViewability(current, visibleRatioBps: 10000, continuousVisibleMs: 1050, pageVisible: true)
            }
        }
    }

    public func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard navigationAction.navigationType == .linkActivated else {
            decisionHandler(.allow)
            return
        }
        if let decision = activeDecision, let safeURL = client.resolveSafeLanding(decision) {
            onOpenURL?(safeURL)
        }
        decisionHandler(.cancel)
    }

    public func destroy() {
        viewabilityTimer?.invalidate()
        viewabilityTimer = nil
        if let decision = activeDecision, !rendered {
            Task { [client] in
                _ = try? await client.releaseOnNoRender(decision, reason: "view_destroyed")
            }
        }
        activeDecision = nil
    }

    deinit {
        viewabilityTimer?.invalidate()
    }
}
#endif
