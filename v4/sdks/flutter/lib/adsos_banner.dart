import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/widgets.dart';
import 'adsos.dart';

/// AdsOS 4.0 Flutter lifecycle-aware banner widget.
/// Requests ads via /v1/ad/request, gates impression emission strictly on real
/// ImageStream / RenderBox load completion (releasing unrendered holds on load error
/// via /v1/reservations/release), measures real RenderBox viewport intersection
/// across foreground frames, and enforces fail-closed click landing URLs.
class AdsosBanner extends StatefulWidget {
  final AdsosClient client;
  final String siteId;
  final String zoneId;
  final String? publisherId;
  final String deviceType;
  final Map<String, dynamic> consent;
  final String? geoCountry;
  final List<String>? keywords;
  final double width;
  final double height;
  final void Function(Uri target)? onOpenLanding;
  final void Function(Map<String, dynamic> decision)? onFilled;
  final VoidCallback? onNoFill;
  final void Function(Object error)? onError;

  const AdsosBanner({
    super.key,
    required this.client,
    required this.siteId,
    required this.zoneId,
    required this.consent,
    this.publisherId,
    this.deviceType = 'mobile',
    this.geoCountry,
    this.keywords,
    this.width = 320,
    this.height = 50,
    this.onOpenLanding,
    this.onFilled,
    this.onNoFill,
    this.onError,
  });

  @override
  State<AdsosBanner> createState() => _AdsosBannerState();
}

class _AdsosBannerState extends State<AdsosBanner> with WidgetsBindingObserver {
  Map<String, dynamic>? _decision;
  bool _rendered = false;
  bool _renderFailed = false;
  bool _anchored = false;
  int _continuousVisibleMs = 0;
  DateTime? _lastTickAt;
  Timer? _viewTimer;
  ImageStream? _imageStream;
  ImageStreamListener? _imageListener;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      widget.client.onForeground();
      _lastTickAt = DateTime.now();
      if (_rendered && !_renderFailed && _decision != null && _viewTimer == null) {
        _startViewabilityObserver(_decision!);
      }
    } else if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      widget.client.onBackground();
      _continuousVisibleMs = 0;
      _viewTimer?.cancel();
      _viewTimer = null;
    }
  }

  Future<void> _load() async {
    _rendered = false;
    _renderFailed = false;
    _anchored = false;
    _continuousVisibleMs = 0;
    _clearImageListener();
    try {
      final decision = await widget.client.requestAd(
        siteId: widget.siteId,
        zoneId: widget.zoneId,
        publisherId: widget.publisherId,
        deviceType: widget.deviceType,
        width: widget.width.round(),
        height: widget.height.round(),
        geoCountry: widget.geoCountry,
        consent: widget.consent,
        keywords: widget.keywords,
      );
      if (!mounted) {
        if (decision != null) {
          unawaited(widget.client.releaseOnNoRender(decision, reason: 'widget_unmounted'));
        }
        return;
      }
      if (decision == null) {
        widget.onNoFill?.call();
        return;
      }
      setState(() {
        _decision = decision;
      });
      widget.onFilled?.call(decision);

      final imageUrl = (decision['imageUrl'] as String? ?? '').trim();
      if (imageUrl.isNotEmpty) {
        _observeNetworkImage(decision, imageUrl);
      } else {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _decision == decision && !_rendered && !_renderFailed) {
            _onAssetRendered(decision);
          }
        });
      }
    } catch (err) {
      widget.onError?.call(err);
      widget.onNoFill?.call();
    }
  }

  void _observeNetworkImage(Map<String, dynamic> decision, String imageUrl) {
    final stream = NetworkImage(imageUrl).resolve(ImageConfiguration.empty);
    final listener = ImageStreamListener(
      (ImageInfo info, bool synchronousCall) {
        if (!mounted || _decision != decision || _rendered || _renderFailed) return;
        if (info.image.width <= 0 || info.image.height <= 0) {
          _onAssetFailed(decision, 'asset_empty_image');
          return;
        }
        _onAssetRendered(decision);
      },
      onError: (Object err, StackTrace? stack) {
        if (!mounted || _decision != decision || _rendered || _renderFailed) return;
        _onAssetFailed(decision, 'asset_load_error');
        widget.onError?.call(err);
      },
    );
    _imageStream = stream;
    _imageListener = listener;
    stream.addListener(listener);
  }

  void _clearImageListener() {
    if (_imageStream != null && _imageListener != null) {
      _imageStream!.removeListener(_imageListener!);
    }
    _imageStream = null;
    _imageListener = null;
  }

  void _onAssetRendered(Map<String, dynamic> decision) {
    if (_rendered || _renderFailed) return;
    setState(() {
      _rendered = true;
    });
    unawaited(widget.client.trackImpression(decision, rendered: true));
    _startViewabilityObserver(decision);
  }

  void _onAssetFailed(Map<String, dynamic> decision, String reason) {
    if (_renderFailed || _rendered) return;
    _renderFailed = true;
    _viewTimer?.cancel();
    _viewTimer = null;
    unawaited(widget.client.releaseOnNoRender(decision, reason: reason));
  }

  int _computeVisibleRatioBps() {
    if (!mounted) return 0;
    final renderObj = context.findRenderObject();
    if (renderObj is! RenderBox || !renderObj.hasSize || !renderObj.attached) {
      return 0;
    }
    final size = renderObj.size;
    final totalArea = size.width * size.height;
    if (totalArea <= 0) return 0;
    final topLeft = renderObj.localToGlobal(Offset.zero);
    final viewport = MediaQuery.sizeOf(context);
    final ix0 = math.max(0.0, topLeft.dx);
    final iy0 = math.max(0.0, topLeft.dy);
    final ix1 = math.min(viewport.width, topLeft.dx + size.width);
    final iy1 = math.min(viewport.height, topLeft.dy + size.height);
    if (ix1 <= ix0 || iy1 <= iy0) return 0;
    final visibleArea = (ix1 - ix0) * (iy1 - iy0);
    return ((visibleArea / totalArea) * 10000.0).round().clamp(0, 10000);
  }

  void _startViewabilityObserver(Map<String, dynamic> decision) {
    _viewTimer?.cancel();
    _lastTickAt = DateTime.now();
    _viewTimer = Timer.periodic(const Duration(milliseconds: 100), (Timer timer) {
      if (!mounted || _decision != decision || _renderFailed) {
        timer.cancel();
        return;
      }
      final ratioBps = _computeVisibleRatioBps();
      final now = DateTime.now();
      if (widget.client.isForeground && ratioBps >= 5000) {
        if (!_anchored) {
          _anchored = true;
          _lastTickAt = now;
          unawaited(widget.client.trackViewability(decision, visibleRatioBps: ratioBps, continuousVisibleMs: 0, pageVisible: true));
        } else if (_lastTickAt != null) {
          _continuousVisibleMs += now.difference(_lastTickAt!).inMilliseconds;
          _lastTickAt = now;
          if (_continuousVisibleMs >= 1050) {
            final elapsed = _continuousVisibleMs;
            timer.cancel();
            _viewTimer = null;
            unawaited(widget.client.trackViewability(decision, visibleRatioBps: ratioBps, continuousVisibleMs: elapsed, pageVisible: true));
          }
        }
      } else {
        _continuousVisibleMs = 0;
        _lastTickAt = now;
      }
    });
  }

  void _handleTap() {
    final decision = _decision;
    if (decision == null) return;
    final target = widget.client.resolveSafeLanding(decision);
    if (target != null) {
      widget.onOpenLanding?.call(target);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _viewTimer?.cancel();
    _clearImageListener();
    if (_decision != null && !_rendered) {
      unawaited(widget.client.releaseOnNoRender(_decision!, reason: 'widget_disposed'));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final decision = _decision;
    if (decision == null) {
      return SizedBox(width: widget.width, height: widget.height);
    }
    final imageUrl = decision['imageUrl'] as String?;
    final title = (decision['title'] as String? ?? '').trim();
    return GestureDetector(
      onTap: _handleTap,
      child: SizedBox(
        width: widget.width,
        height: widget.height,
        child: imageUrl != null && imageUrl.isNotEmpty
            ? Image.network(imageUrl, fit: BoxFit.contain)
            : Center(child: Text(title.isNotEmpty ? title : 'Sponsored')),
      ),
    );
  }
}
