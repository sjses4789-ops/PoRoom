import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'repo.dart';

enum CallPhase { idle, outgoing, incoming, connecting, connected }

/// 'video' = 양쪽 영상통화, 'camera' = 부모가 아이 카메라를 보기(아이 동의 필수, 영상만·소리 없음).
class CallService extends ChangeNotifier {
  CallService(this.repo, this.profile);
  final Repo repo;
  final Profile profile;

  final localRenderer = RTCVideoRenderer();
  final remoteRenderer = RTCVideoRenderer();

  CallPhase phase = CallPhase.idle;
  String? kind;
  String? callId;
  String? notice; // 거절·종료 같은 안내 문구
  bool micOn = true, camOn = true;

  bool get iAmCaller => _callerIsMe;
  bool _callerIsMe = false;
  bool get isCamera => kind == 'camera';

  /// 이 통화에서 내 카메라가 상대에게 보이는가.
  bool get sendingVideo =>
      kind == 'video' || (kind == 'camera' && !_callerIsMe);

  StreamSubscription? _sub;
  RealtimeChannel? _chan;
  RTCPeerConnection? _pc;
  MediaStream? _local;
  Timer? _ringTimeout;
  final List<RTCIceCandidate> _pendingIce = [];
  bool _remoteSet = false, _disposed = false;
  String? _lastSeen; // 이미 처리한 통화 id (지난 요청이 다시 울리지 않게)

  static const _stunTurn = [
    {'urls': 'stun:stun.l.google.com:19302'},
    // TURN 서버가 있으면 실행 때 넘긴다: --dart-define=TURN_URL=turn:... TURN_USER=... TURN_PASS=...
    if (String.fromEnvironment('TURN_URL') != '')
      {
        'urls': String.fromEnvironment('TURN_URL'),
        'username': String.fromEnvironment('TURN_USER'),
        'credential': String.fromEnvironment('TURN_PASS'),
      },
  ];

  Future<void> init() async {
    await localRenderer.initialize();
    await remoteRenderer.initialize();
    _sub = repo
        .latestCall(profile.familyId)
        .listen(
          _onCall,
          onError: (Object e) => debugPrint('call stream error: $e'),
        );
  }

  // ── 시작/응답/종료 ──

  Future<void> start(String k) async {
    if (phase != CallPhase.idle) return;
    notice = null;
    kind = k;
    _callerIsMe = true;
    try {
      // 거는 쪽 미디어 준비(권한 팝업이 먼저 뜨게)
      if (sendingVideo) await _openMedia(audio: k == 'video');
      callId = await repo.createCall(profile.familyId, k);
      _lastSeen = callId;
      await _openChannel();
      phase = CallPhase.outgoing;
      notifyListeners();
      // 45초 안에 받지 않으면 자동 취소
      _ringTimeout = Timer(const Duration(seconds: 45), () {
        if (phase == CallPhase.outgoing) {
          notice = '받지 않았어요';
          hangUp();
        }
      });
    } catch (e) {
      notice = '통화를 시작하지 못했어요: $e';
      await _cleanup();
    }
  }

  Future<void> accept() async {
    if (phase != CallPhase.incoming || callId == null) return;
    try {
      phase = CallPhase.connecting;
      notifyListeners();
      if (sendingVideo) await _openMedia(audio: kind == 'video');
      await _openChannel();
      await _createPc();
      await repo.setCallStatus(callId!, 'accepted');
    } catch (e) {
      notice = '통화를 연결하지 못했어요: $e';
      final id = callId;
      if (id != null) repo.setCallStatus(id, 'ended').ignore();
      await _cleanup();
    }
  }

  Future<void> decline() async {
    final id = callId;
    if (id != null) repo.setCallStatus(id, 'declined').ignore();
    await _cleanup();
  }

  Future<void> hangUp() async {
    final id = callId;
    if (id != null) repo.setCallStatus(id, 'ended').ignore();
    await _cleanup();
  }

  void toggleMic() {
    micOn = !micOn;
    _local?.getAudioTracks().forEach((t) => t.enabled = micOn);
    notifyListeners();
  }

  void toggleCam() {
    camOn = !camOn;
    _local?.getVideoTracks().forEach((t) => t.enabled = camOn);
    notifyListeners();
  }

  Future<void> flipCam() async {
    final v = _local?.getVideoTracks();
    if (v != null && v.isNotEmpty) await Helper.switchCamera(v.first);
  }

  // ── 통화 상태 변화 (calls 테이블) ──

  Future<void> _onCall(Map<String, dynamic>? row) async {
    if (row == null || _disposed) return;
    final id = row['id'] as String;
    final status = row['status'] as String;
    final byMe = row['requested_by'] == profile.userId;

    if (id != callId) {
      // 새 요청: 상대가 건 것이고, 방금 온 것만 울린다.
      if (status == 'requested' &&
          !byMe &&
          id != _lastSeen &&
          phase == CallPhase.idle) {
        final at = DateTime.tryParse('${row['created_at']}');
        if (at != null &&
            DateTime.now().toUtc().difference(at.toUtc()).inSeconds < 50) {
          _lastSeen = id;
          callId = id;
          kind = row['kind'] as String;
          _callerIsMe = false;
          notice = null;
          phase = CallPhase.incoming;
          notifyListeners();
          // 받지 않고 두면 50초 뒤 조용히 닫는다
          _ringTimeout = Timer(const Duration(seconds: 50), () {
            if (phase == CallPhase.incoming && callId == id) _cleanup();
          });
        }
      }
      return;
    }

    switch (status) {
      case 'accepted':
        if (_callerIsMe && phase == CallPhase.outgoing) {
          _ringTimeout?.cancel();
          phase = CallPhase.connecting;
          notifyListeners();
          try {
            await _createPc();
            final offer = await _pc!.createOffer();
            await _pc!.setLocalDescription(offer);
            _send({'t': 'offer', 'sdp': offer.sdp, 'type': offer.type});
          } catch (e) {
            notice = '연결에 실패했어요: $e';
            await hangUp();
          }
        }
      case 'declined':
        notice = _callerIsMe ? '상대가 거절했어요' : null;
        await _cleanup();
      case 'ended':
        if (phase != CallPhase.idle) notice = '통화가 끝났어요';
        await _cleanup();
    }
  }

  // ── WebRTC ──

  Future<void> _openMedia({required bool audio}) async {
    _local = await navigator.mediaDevices.getUserMedia({
      'audio': audio,
      'video': {'facingMode': 'user', 'width': 640, 'height': 480},
    });
    localRenderer.srcObject = _local;
  }

  Future<void> _createPc() async {
    final pc = await createPeerConnection({'iceServers': _stunTurn});
    _pc = pc;
    pc.onIceCandidate = (c) {
      if (c.candidate != null) {
        _send({
          't': 'ice',
          'candidate': c.candidate,
          'sdpMid': c.sdpMid,
          'sdpMLineIndex': c.sdpMLineIndex,
        });
      }
    };
    pc.onTrack = (e) {
      if (e.streams.isNotEmpty) {
        remoteRenderer.srcObject = e.streams.first;
        notifyListeners();
      }
    };
    pc.onConnectionState = (s) {
      if (s == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        phase = CallPhase.connected;
        notifyListeners();
      } else if (s == RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
        notice = '연결이 끊어졌어요';
        hangUp();
      }
    };
    final local = _local;
    if (local != null) {
      for (final t in local.getTracks()) {
        await pc.addTrack(t, local);
      }
    } else {
      // 보기만 하는 쪽(부모의 카메라 확인): 영상 수신 전용
      await pc.addTransceiver(
        kind: RTCRtpMediaType.RTCRtpMediaTypeVideo,
        init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
      );
    }
  }

  Future<void> _openChannel() async {
    final ch = repo.signalChannel(callId!);
    ch.onBroadcast(
      event: 'sig',
      callback: (m) {
        final p = m['payload'] is Map
            ? Map<String, dynamic>.from(m['payload'])
            : m;
        _onSignal(p);
      },
    );
    final ready = Completer<void>();
    ch.subscribe((status, [err]) {
      if (status == RealtimeSubscribeStatus.subscribed && !ready.isCompleted)
        ready.complete();
      if (err != null && !ready.isCompleted) ready.completeError(err);
    });
    _chan = ch;
    await ready.future.timeout(const Duration(seconds: 10));
  }

  void _send(Map<String, dynamic> msg) =>
      _chan?.sendBroadcastMessage(event: 'sig', payload: msg);

  Future<void> _onSignal(Map<String, dynamic> m) async {
    final pc = _pc;
    if (pc == null || _disposed) return;
    try {
      switch (m['t']) {
        case 'offer':
          await pc.setRemoteDescription(
            RTCSessionDescription(m['sdp'], m['type']),
          );
          _remoteSet = true;
          final ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          _send({'t': 'answer', 'sdp': ans.sdp, 'type': ans.type});
          await _flushIce();
        case 'answer':
          await pc.setRemoteDescription(
            RTCSessionDescription(m['sdp'], m['type']),
          );
          _remoteSet = true;
          await _flushIce();
        case 'ice':
          final c = RTCIceCandidate(
            m['candidate'],
            m['sdpMid'],
            m['sdpMLineIndex'],
          );
          if (_remoteSet) {
            await pc.addCandidate(c);
          } else {
            _pendingIce.add(c);
          }
      }
    } catch (e) {
      debugPrint('signal error: $e');
    }
  }

  Future<void> _flushIce() async {
    for (final c in _pendingIce) {
      await _pc?.addCandidate(c);
    }
    _pendingIce.clear();
  }

  Future<void> _cleanup() async {
    _ringTimeout?.cancel();
    final ch = _chan;
    _chan = null;
    if (ch != null) repo.db.removeChannel(ch).ignore();
    await _pc?.close();
    _pc = null;
    for (final t in _local?.getTracks() ?? <MediaStreamTrack>[]) {
      await t.stop();
    }
    await _local?.dispose();
    _local = null;
    localRenderer.srcObject = null;
    remoteRenderer.srcObject = null;
    _pendingIce.clear();
    _remoteSet = false;
    callId = null;
    kind = null;
    micOn = camOn = true;
    phase = CallPhase.idle;
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _sub?.cancel();
    // 정리가 끝난 뒤에 화면 렌더러를 해제한다.
    _cleanup().whenComplete(() {
      localRenderer.dispose();
      remoteRenderer.dispose();
    });
    super.dispose();
  }
}
