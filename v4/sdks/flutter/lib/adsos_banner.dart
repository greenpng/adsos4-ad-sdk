import 'dart:async';
import 'package:flutter/widgets.dart';
import 'adsos.dart';

/// AdsOS 4.0 Flutter lifecycle-aware banner widget.
/// Requests ads via /v1/ad/request, tracks signed impression and two-phase MRC
/// viewability via /v1/events/batch, validates click targets fail-closed, and
/// releases unrendered budget holds via /v1/reservations/release on dispose.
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
  });

  @override
  State<AdsosBanner> createState() => _AdsosBannerState();
}

class _AdsosBannerState extends State<AdsosBanner> with WidgetsBindingObserver {
  Map<String, dynamic>? _decision;
  bool _rendered = false;
  Timer? _viewTimer;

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
    } else if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      widget.client.onBackground();
      _viewTimer?.cancel();
    }
  }

  Future<void> _load() async {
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
        _rendered = true;
      });
      widget.onFilled?.call(decision);
      unawaited(widget.client.trackImpression(decision, rendered: true));
      unawaited(widget.client.trackViewability(decision, visibleRatioBps: 10000, continuousVisibleMs: 0));
      _viewTimer?.cancel();
      _viewTimer = Timer(const Duration(milliseconds: 1050), () {
        if (mounted && widget.client.isForeground && _decision != null) {
          unawaited(widget.client.trackViewability(_decision!, visibleRatioBps: 10000, continuousVisibleMs: 1050));
        }
      });
    } catch (_) {
      widget.onNoFill?.call();
    }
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
