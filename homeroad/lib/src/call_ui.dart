import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import 'app_state.dart';
import 'call.dart';
import 'theme.dart';

/// 앱 어디에서든 통화 요청·통화 화면이 위에 덮이도록 감싼다.
class CallOverlay extends StatelessWidget {
  const CallOverlay({super.key, required this.state, required this.child});
  final AppState state;
  final Widget child;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: state,
    builder: (context, _) {
      final c = state.call;
      if (c == null) return child;
      return Stack(
        children: [
          child,
          ListenableBuilder(
            listenable: c,
            builder: (context, _) => _Notice(
              c: c,
              child: c.phase == CallPhase.idle
                  ? const SizedBox.shrink()
                  : Positioned.fill(
                      child: _CallScreen(state: state, c: c),
                    ),
            ),
          ),
        ],
      );
    },
  );
}

/// 통화가 끝난 이유(거절·부재중 등)를 한 번 알려 준다.
class _Notice extends StatefulWidget {
  const _Notice({required this.c, required this.child});
  final CallService c;
  final Widget child;
  @override
  State<_Notice> createState() => _NoticeState();
}

class _NoticeState extends State<_Notice> {
  @override
  Widget build(BuildContext context) {
    final msg = widget.c.notice;
    if (msg != null && widget.c.phase == CallPhase.idle) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        widget.c.notice = null;
        ScaffoldMessenger.maybeOf(context)
            ?.showSnackBar(SnackBar(content: Text(msg)));
      });
    }
    return widget.child;
  }
}

class _CallScreen extends StatelessWidget {
  const _CallScreen({required this.state, required this.c});
  final AppState state;
  final CallService c;

  String get other => state.isParent ? state.childName : state.parentName;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFFFFF1F6),
      child: SafeArea(
        child: switch (c.phase) {
          CallPhase.incoming => _ringing(
            icon: c.isCamera
                ? Icons.visibility_outlined
                : Icons.videocam_outlined,
            title: c.isCamera ? '$other가 내 카메라를 보고 싶어해요' : '$other에게 영상통화가 왔어요',
            sub: c.isCamera
                ? '허용하면 내 카메라 영상만 보여요(소리는 전달되지 않아요).\n언제든 끌 수 있어요.'
                : null,
            actions: [
              _Round(Icons.call_end, '거절', const Color(0xFFFF8E8E), c.decline),
              _Round(
                Icons.check,
                c.isCamera ? '허용' : '받기',
                const Color(0xFF7FD4B5),
                c.accept,
              ),
            ],
          ),
          CallPhase.outgoing => _ringing(
            icon: Icons.videocam_outlined,
            title: c.isCamera
                ? '$other에게 카메라 허용을 요청하는 중...'
                : '$other에게 거는 중...',
            sub: c.isCamera ? '$other가 허용해야 카메라가 보여요' : null,
            actions: [
              _Round(Icons.call_end, '취소', const Color(0xFFFF8E8E), c.hangUp),
            ],
          ),
          _ => _active(context),
        },
      ),
    );
  }

  Widget _ringing({
    required IconData icon,
    required String title,
    String? sub,
    required List<Widget> actions,
  }) => Padding(
    padding: const EdgeInsets.all(32),
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          width: 120,
          height: 120,
          decoration: const BoxDecoration(
            color: coinYellow,
            shape: BoxShape.circle,
          ),
          child: Icon(icon, size: 56, color: ink),
        ),
        const SizedBox(height: 28),
        Text(title, textAlign: TextAlign.center, style: heading(26)),
        if (sub != null) ...[
          const SizedBox(height: 12),
          Text(sub, textAlign: TextAlign.center, style: body(15)),
        ],
        const SizedBox(height: 48),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (final a in actions)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: a,
              ),
          ],
        ),
      ],
    ),
  );

  Widget _active(BuildContext context) {
    // 아이 카메라 확인 중 보내는 쪽(아이)은 내 화면을 그대로 보여 준다.
    final iAmCameraSource = c.isCamera && !c.iAmCaller;
    final main = iAmCameraSource ? c.localRenderer : c.remoteRenderer;
    return Stack(
      children: [
        Positioned.fill(
          child: Container(
            margin: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF33284A),
              borderRadius: BorderRadius.circular(28),
            ),
            clipBehavior: Clip.antiAlias,
            child: RTCVideoView(
              main,
              objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
              mirror: iAmCameraSource,
            ),
          ),
        ),
        if (c.phase == CallPhase.connecting)
          Positioned.fill(
            child: Center(
              child: Text('연결하는 중...', style: heading(22, color: Colors.white)),
            ),
          ),
        if (iAmCameraSource)
          Positioned(
            left: 24,
            right: 24,
            top: 24,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: const Color(0xFFFFF3A6),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  const Icon(Icons.visibility, color: ink),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      '$other가 내 카메라를 보고 있어요',
                      style: body(15, bold: true),
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (c.kind == 'video')
          Positioned(
            right: 28,
            top: 28,
            width: 110,
            height: 150,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: Container(
                decoration: BoxDecoration(
                  border: Border.all(color: Colors.white, width: 3),
                  borderRadius: BorderRadius.circular(18),
                ),
                child: RTCVideoView(
                  c.localRenderer,
                  mirror: true,
                  objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                ),
              ),
            ),
          ),
        Positioned(
          left: 0,
          right: 0,
          bottom: 28,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (c.kind == 'video') ...[
                _Round(
                  c.micOn ? Icons.mic : Icons.mic_off,
                  c.micOn ? '마이크' : '꺼짐',
                  Colors.white,
                  c.toggleMic,
                  small: true,
                ),
                const SizedBox(width: 14),
              ],
              if (c.sendingVideo) ...[
                _Round(
                  c.camOn ? Icons.videocam : Icons.videocam_off,
                  c.camOn ? '카메라' : '꺼짐',
                  Colors.white,
                  c.toggleCam,
                  small: true,
                ),
                const SizedBox(width: 14),
                _Round(
                  Icons.cameraswitch_outlined,
                  '전환',
                  Colors.white,
                  c.flipCam,
                  small: true,
                ),
                const SizedBox(width: 14),
              ],
              _Round(
                Icons.call_end,
                iAmCameraSource ? '카메라 끄기' : '종료',
                const Color(0xFFFF8E8E),
                c.hangUp,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Round extends StatelessWidget {
  const _Round(
    this.icon,
    this.label,
    this.color,
    this.onTap, {
    this.small = false,
  });
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
  final bool small;
  @override
  Widget build(BuildContext context) {
    final d = small ? 56.0 : 72.0;
    return Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: d,
              height: d,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                boxShadow: const [
                  BoxShadow(color: Color(0x3333284A), offset: Offset(0, 4)),
                ],
              ),
              child: Icon(icon, size: small ? 26 : 34, color: ink),
            ),
            const SizedBox(height: 6),
            Text(label, style: body(12, bold: true, color: ink)),
          ],
        ),
      ),
    );
  }
}
