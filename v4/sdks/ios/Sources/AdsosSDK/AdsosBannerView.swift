#if canImport(UIKit) && canImport(WebKit)
import UIKit
import WebKit

/// AdsOS 4.0 iOS lifecycle-aware banner container view.
/// Renders ad creatives inside a sandboxed WKWebView, gates impression emission on
/// navigation finish (calling releaseOnNoRender on navigation error), measures real
/// window-rect intersection across foreground ticks, validates click landing targets
/// fail-closed, and releases unrendered holds via /v1/reservations/release on teardown.
public final class AdsosBannerView: UIView, WKNavigationDelegate {
    private let client: AdsosClient
    private let webView: WKWebView
    private var activeDecision: AdsosClient.Decision?
    private var rendered = false
    private var renderFailed = false
    private var foreground = true
    private var anchored = false
    private var continuousVisibleMs: Int64 = 0
    private var lastTickAt: Date?
    private var viewabilityTimer: Timer?
    private var observers: [NSObjectProtocol] = []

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
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.onBackground()
        })
        observers.append(nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.onForeground()
        })
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    public func onForeground() {
        foreground = true
        client.onForeground()
        lastTickAt = Date()
        if rendered, !renderFailed, let decision = activeDecision, viewabilityTimer == nil {
            startViewabilityObserver(decision)
        }
    }

    public func onBackground() {
        foreground = false
        client.onBackground()
        continuousVisibleMs = 0
        viewabilityTimer?.invalidate()
        viewabilityTimer = nil
    }

    public func load(_ input: AdsosClient.AdInput) {
        rendered = false
        renderFailed = false
        anchored = false
        continuousVisibleMs = 0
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

    public func computeVisibleRatioBps() -> Int {
        guard !isHidden, alpha > 0.01, let win = window else { return 0 }
        let totalArea = bounds.width * bounds.height
        guard totalArea > 0 else { return 0 }
        let inWindow = convert(bounds, to: win)
        let clipped = inWindow.intersection(win.bounds)
        guard !clipped.isNull else { return 0 }
        let visibleArea = max(0, clipped.width) * max(0, clipped.height)
        let bps = Int((visibleArea / totalArea * 10000.0).rounded())
        return max(0, min(10000, bps))
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let decision = activeDecision, !rendered, !renderFailed else { return }
        rendered = true
        Task { [weak self] in
            guard let self else { return }
            _ = try? await self.client.trackImpression(decision, rendered: true)
        }
        startViewabilityObserver(decision)
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handleAssetLoadFailure(error)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handleAssetLoadFailure(error)
    }

    private func handleAssetLoadFailure(_ error: Error) {
        guard !renderFailed, !rendered, let decision = activeDecision else { return }
        renderFailed = true
        viewabilityTimer?.invalidate()
        viewabilityTimer = nil
        Task { [client] in
            _ = try? await client.releaseOnNoRender(decision, reason: "asset_load_error")
        }
        onError?(error)
    }

    private func startViewabilityObserver(_ decision: AdsosClient.Decision) {
        viewabilityTimer?.invalidate()
        lastTickAt = Date()
        viewabilityTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] timer in
            guard let self, let current = self.activeDecision, current.requestId == decision.requestId else {
                timer.invalidate()
                return
            }
            let ratioBps = self.computeVisibleRatioBps()
            let now = Date()
            if self.foreground, ratioBps >= 5000 {
                if !self.anchored {
                    self.anchored = true
                    self.lastTickAt = now
                    Task {
                        _ = try? await self.client.trackViewability(current, visibleRatioBps: ratioBps, continuousVisibleMs: 0, pageVisible: true)
                    }
                } else if let prev = self.lastTickAt {
                    self.continuousVisibleMs += Int64(max(0, now.timeIntervalSince(prev) * 1000.0))
                    self.lastTickAt = now
                    if self.continuousVisibleMs >= 1050 {
                        let elapsed = self.continuousVisibleMs
                        timer.invalidate()
                        self.viewabilityTimer = nil
                        Task {
                            _ = try? await self.client.trackViewability(current, visibleRatioBps: ratioBps, continuousVisibleMs: Int(elapsed), pageVisible: true)
                        }
                    }
                }
            } else {
                self.continuousVisibleMs = 0
                self.lastTickAt = now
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
        for obs in observers {
            NotificationCenter.default.removeObserver(obs)
        }
    }
}
#endif
