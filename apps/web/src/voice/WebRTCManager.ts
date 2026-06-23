import type { IceServerConfig } from '@anon-chat/shared';

/** Opus codec optimizations for voice chat */
const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  sampleRate: 48000,
  channelCount: 1,
};

/** Video resolution tiers */
export type VideoQuality = 'low' | 'medium' | 'high';
const VIDEO_CONSTRAINTS: Record<VideoQuality, MediaTrackConstraints> = {
  low: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } },
  medium: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
  high: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
};

/** Preferred codecs & bitrate for Opus voice */
function applyOpusOptimizations(pc: RTCPeerConnection) {
  const transceivers = pc.getTransceivers();
  for (const t of transceivers) {
    if (t.sender.track?.kind !== 'audio') continue;
    const codecs = RTCRtpSender.getCapabilities?.('audio')?.codecs;
    if (!codecs) continue;
    // Prefer Opus
    const opusCodecs = codecs.filter((c) => c.mimeType === 'audio/opus');
    const otherCodecs = codecs.filter((c) => c.mimeType !== 'audio/opus');
    try {
      t.setCodecPreferences([...opusCodecs, ...otherCodecs]);
    } catch {
      // setCodecPreferences not supported in all browsers
    }
  }
}

/** Modify SDP to set Opus bitrate & DTX */
function optimizeSdp(sdp: string): string {
  // Set maxaveragebitrate to 32kbps for voice, enable DTX (discontinuous transmission)
  return sdp.replace(
    /a=fmtp:111 /g,
    'a=fmtp:111 maxaveragebitrate=32000;usedtx=1;',
  );
}

/** Prefer VP9 > VP8 for video quality */
function applyVideoOptimizations(pc: RTCPeerConnection) {
  const transceivers = pc.getTransceivers();
  for (const t of transceivers) {
    if (t.sender.track?.kind !== 'video') continue;
    const codecs = RTCRtpSender.getCapabilities?.('video')?.codecs;
    if (!codecs) continue;
    const vp9 = codecs.filter((c) => c.mimeType === 'video/VP9');
    const vp8 = codecs.filter((c) => c.mimeType === 'video/VP8');
    const rest = codecs.filter((c) => c.mimeType !== 'video/VP9' && c.mimeType !== 'video/VP8');
    try {
      t.setCodecPreferences([...vp9, ...vp8, ...rest]);
    } catch {
      // setCodecPreferences not supported
    }
  }
}

export interface PeerState {
  pc: RTCPeerConnection;
  audioElement: HTMLAudioElement;
  gainNode: GainNode;
  analyser: AnalyserNode;
  isSpeaking: boolean;
}

export type OnSpeakingChange = (userId: string, isSpeaking: boolean) => void;
export type OnSignal = (targetUserId: string, type: 'offer' | 'answer' | 'ice-candidate', data: unknown) => void;
export type OnPeerConnected = (userId: string) => void;
export type OnPeerDisconnected = (userId: string) => void;
export type OnRemoteVideoStream = (userId: string, stream: MediaStream | null) => void;
export type OnScreenShareStopped = () => void;

export class WebRTCManager {
  private peers = new Map<string, PeerState>();
  private localStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private iceServers: RTCIceServer[] = [];
  private speakingTimers = new Map<string, number>();
  private iceRestartTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private speakingInterval: ReturnType<typeof setInterval> | null = null;
  private isMuted = false;
  private isDeafened = false;

  // Local speaking detection
  private localAnalyser: AnalyserNode | null = null;
  private localIsSpeaking = false;
  private localSpeakingTimer: number | null = null;

  // Video streams
  private localVideoStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private videoQuality: VideoQuality = 'medium';

  // Device IDs for custom audio device selection
  private inputDeviceId: string | undefined;
  private outputDeviceId: string | undefined;

  // Echo cancellation
  private echoCancellationEnabled = true;

  // Noise gate
  private noiseGateEnabled = false;
  private noiseGateThreshold = 15; // 0-128 amplitude scale (maps from 0-100 user scale)
  private noiseGateNode: GainNode | null = null;
  private rawLocalStream: MediaStream | null = null;
  private processedDestination: MediaStreamAudioDestinationNode | null = null;

  // Callbacks
  onSignal: OnSignal | null = null;
  onSpeakingChange: OnSpeakingChange | null = null;
  onLocalSpeakingChange: OnSpeakingChange | null = null;
  onPeerConnected: OnPeerConnected | null = null;
  onPeerDisconnected: OnPeerDisconnected | null = null;
  onRemoteVideoStream: OnRemoteVideoStream | null = null;
  onScreenShareStopped: OnScreenShareStopped | null = null;

  /** Set ICE servers config */
  setIceServers(servers: IceServerConfig[]) {
    this.iceServers = servers as RTCIceServer[];
  }

  /** Set audio input device */
  setInputDevice(deviceId: string | undefined) {
    this.inputDeviceId = deviceId;
    // Re-acquire mic if already connected
    if (this.localStream) {
      this.reacquireMicrophone();
    }
  }

  /** Set audio output device */
  setOutputDevice(deviceId: string | undefined) {
    this.outputDeviceId = deviceId;
    // Apply to all existing peer audio elements
    for (const [, peer] of this.peers) {
      if (deviceId && typeof peer.audioElement.setSinkId === 'function') {
        peer.audioElement.setSinkId(deviceId).catch(() => {});
      }
    }
  }

  /** Configure echo cancellation on the microphone input. */
  setEchoCancellation(enabled: boolean) {
    this.echoCancellationEnabled = enabled;
    // Apply to existing mic track if connected
    if (this.rawLocalStream) {
      const track = this.rawLocalStream.getAudioTracks()[0];
      if (track && typeof track.applyConstraints === 'function') {
        track.applyConstraints({
          echoCancellation: enabled,
          noiseSuppression: enabled,
          autoGainControl: enabled,
        }).catch(() => {});
      }
    }
  }

  /** Configure noise gate. Threshold is 0-100 user scale. */
  setNoiseGate(enabled: boolean, threshold: number) {
    this.noiseGateEnabled = enabled;
    // Map 0-100 user scale to 0-128 amplitude scale
    this.noiseGateThreshold = Math.round((threshold / 100) * 128);
  }

  /** Get current mic input level (0-100) for UI visualization */
  getInputLevel(): number {
    if (!this.localAnalyser) return 0;
    const bufferLength = this.localAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    this.localAnalyser.getByteFrequencyData(dataArray);
    let sum = 0;
    for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
    const avg = sum / bufferLength;
    return Math.min(100, Math.round((avg / 128) * 100));
  }

  /** Acquire local microphone */
  async acquireMicrophone(): Promise<MediaStream> {
    // Guard: navigator.mediaDevices requires Secure Context
    // In Electron, HTTP origins (non-localhost) are NOT secure by default
    if (!navigator.mediaDevices) {
      throw new Error(
        'navigator.mediaDevices is unavailable. ' +
        'This usually means the page is loaded from a non-secure origin (HTTP non-localhost). ' +
        'In Electron, ensure the --unsafely-treat-insecure-origin-as-secure flag is set.',
      );
    }

    // Resume AudioContext first (required for Chrome/Electron autoplay policy)
    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        console.log('[WebRTC] AudioContext resumed, state:', ctx.state);
      } catch (err) {
        console.error('[WebRTC] AudioContext resume failed:', err);
        // Continue anyway - getUserMedia might still work without AudioContext pipeline
      }
    }

    const baseConstraints: MediaStreamConstraints = {
      audio: {
        ...AUDIO_CONSTRAINTS,
        echoCancellation: this.echoCancellationEnabled,
        noiseSuppression: this.echoCancellationEnabled,
        autoGainControl: this.echoCancellationEnabled,
        ...(this.inputDeviceId ? { deviceId: { exact: this.inputDeviceId } } : {}),
      },
      video: false,
    };

    let rawStream: MediaStream;
    try {
      rawStream = await navigator.mediaDevices.getUserMedia(baseConstraints);
    } catch (err) {
      // If specific device ID failed (stale/unplugged device), fall back to default
      if (this.inputDeviceId) {
        console.warn('[WebRTC] Specified input device failed, falling back to default:', err);
        this.inputDeviceId = undefined;
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: AUDIO_CONSTRAINTS,
          video: false,
        });
      } else {
        throw err;
      }
    }

    // Validate raw stream has audio tracks
    const audioTracks = rawStream.getAudioTracks();
    console.log('[WebRTC] getUserMedia success:', {
      tracks: audioTracks.length,
      trackState: audioTracks[0]?.readyState,
      trackEnabled: audioTracks[0]?.enabled,
      trackLabel: audioTracks[0]?.label,
    });

    if (audioTracks.length === 0) {
      throw new Error('getUserMedia returned stream with no audio tracks');
    }
    if (audioTracks[0].readyState !== 'live') {
      console.warn('[WebRTC] Audio track state is not live:', audioTracks[0].readyState);
    }

    this.rawLocalStream = rawStream;

    // Set up audio pipeline: rawStream → [AnalyserNode] + [NoiseGate GainNode] → processedStream
    // Only use pipeline if AudioContext is in running state
    if (ctx.state === 'running') {
      try {
        const source = ctx.createMediaStreamSource(rawStream);

        // Speaking detection analyser (on raw stream, unaffected by gate)
        this.localAnalyser = ctx.createAnalyser();
        this.localAnalyser.fftSize = 256;
        this.localAnalyser.smoothingTimeConstant = 0.5;
        source.connect(this.localAnalyser);

        // Noise gate (GainNode that gets set to 0 when below threshold)
        this.noiseGateNode = ctx.createGain();
        this.noiseGateNode.gain.value = 1;

        // Processed output destination
        this.processedDestination = ctx.createMediaStreamDestination();

        // Pipeline: source → noiseGate → processedDestination
        source.connect(this.noiseGateNode);
        this.noiseGateNode.connect(this.processedDestination);

        // Use processed stream for peer connections (noise gate applied)
        this.localStream = this.processedDestination.stream;

        // Validate processed stream has audio tracks
        const processedTracks = this.localStream.getAudioTracks();
        if (processedTracks.length === 0) {
          throw new Error('Processed audio stream has no tracks');
        }
        console.log('[WebRTC] Audio pipeline set up, processed tracks:', processedTracks.length);

        this.startSpeakingDetection();
      } catch (err) {
        console.warn('[WebRTC] Audio pipeline setup error, using raw stream:', err);
        // Fallback: use raw stream directly if audio pipeline fails
        this.localStream = rawStream;
        this.startSpeakingDetection();
      }
    } else {
      console.warn('[WebRTC] AudioContext not running (state:', ctx.state, '), using raw stream directly');
      this.localStream = rawStream;
      // Try to set up at least the analyser for speaking detection
      try {
        const source = ctx.createMediaStreamSource(rawStream);
        this.localAnalyser = ctx.createAnalyser();
        this.localAnalyser.fftSize = 256;
        this.localAnalyser.smoothingTimeConstant = 0.5;
        source.connect(this.localAnalyser);
        this.startSpeakingDetection();
      } catch {
        console.warn('[WebRTC] Even basic analyser setup failed');
      }
    }

    if (this.isMuted) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = false;
      }
    }

    return this.localStream;
  }

  /** Re-acquire microphone with new device (public for auto-switch) */
  async reacquireMicrophone() {
    if (!this.localStream) return;

    // Stop old tracks (both raw and processed)
    if (this.rawLocalStream) {
      for (const track of this.rawLocalStream.getAudioTracks()) {
        track.stop();
      }
    }
    for (const track of this.localStream.getAudioTracks()) {
      track.stop();
    }

    try {
      const newStream = await this.acquireMicrophone();

      // Replace track in all existing peer connections
      const newTrack = newStream.getAudioTracks()[0];
      for (const [, peer] of this.peers) {
        const senders = peer.pc.getSenders();
        const audioSender = senders.find((s) => s.track?.kind === 'audio');
        if (audioSender && newTrack) {
          await audioSender.replaceTrack(newTrack);
        }
      }
    } catch (err) {
      console.error('Failed to reacquire microphone:', err);
    }
  }

  /** Create a peer connection and initiate an offer */
  async createOffer(remoteUserId: string): Promise<void> {
    const pc = this.createPeerConnection(remoteUserId);

    // Add local audio tracks
    if (this.localStream) {
      const tracks = this.localStream.getTracks();
      console.log('[WebRTC] createOffer: adding', tracks.length, 'track(s) to peer', remoteUserId);
      for (const track of tracks) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      console.warn('[WebRTC] createOffer: no localStream available for peer', remoteUserId);
    }

    applyOpusOptimizations(pc);

    const offer = await pc.createOffer();
    offer.sdp = optimizeSdp(offer.sdp || '');
    await pc.setLocalDescription(offer);

    this.onSignal?.(remoteUserId, 'offer', {
      type: offer.type,
      sdp: offer.sdp,
    });
  }

  /** Handle incoming offer and create answer */
  async handleOffer(remoteUserId: string, offer: RTCSessionDescriptionInit): Promise<void> {
    const hasVideo = offer.sdp?.includes('m=video') ?? false;
    console.log(`[WebRTC] handleOffer from ${remoteUserId}: hasVideo=${hasVideo}, signalingState=${this.peers.get(remoteUserId)?.pc.signalingState ?? 'no-peer'}`);

    let peerState = this.peers.get(remoteUserId);
    if (!peerState) {
      const pc = this.createPeerConnection(remoteUserId);
      if (this.localStream) {
        for (const track of this.localStream.getTracks()) {
          pc.addTrack(track, this.localStream);
        }
      }
      peerState = this.peers.get(remoteUserId)!;
    }

    // Handle renegotiation collision: if we're in 'have-local-offer' state,
    // rollback our offer before applying the remote offer
    if (peerState.pc.signalingState === 'have-local-offer') {
      console.warn(`[WebRTC] handleOffer: collision detected for ${remoteUserId}, rolling back local offer`);
      await peerState.pc.setLocalDescription({ type: 'rollback' });
    }

    await peerState.pc.setRemoteDescription(new RTCSessionDescription(offer));

    applyOpusOptimizations(peerState.pc);

    const answer = await peerState.pc.createAnswer();
    answer.sdp = optimizeSdp(answer.sdp || '');
    await peerState.pc.setLocalDescription(answer);

    console.log(`[WebRTC] handleOffer: answer sent to ${remoteUserId}`);
    this.onSignal?.(remoteUserId, 'answer', {
      type: answer.type,
      sdp: answer.sdp,
    });
  }

  /** Handle incoming answer */
  async handleAnswer(remoteUserId: string, answer: RTCSessionDescriptionInit): Promise<void> {
    const peer = this.peers.get(remoteUserId);
    if (!peer) return;
    await peer.pc.setRemoteDescription(new RTCSessionDescription(answer));
  }

  /** Handle incoming ICE candidate */
  async handleIceCandidate(remoteUserId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const peer = this.peers.get(remoteUserId);
    if (!peer) return;
    try {
      await peer.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      console.warn('Failed to add ICE candidate:', err);
    }
  }

  /** Set mute state for local audio */
  setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  /** Set deafen state (mute all remote audio) */
  setDeafened(deafened: boolean) {
    this.isDeafened = deafened;
    for (const [, peer] of this.peers) {
      peer.audioElement.muted = deafened;
    }
  }

  /** Set volume for a specific peer (0.0 - 2.0) */
  setPeerVolume(userId: string, volume: number) {
    const peer = this.peers.get(userId);
    if (peer) {
      const clamped = Math.max(0, Math.min(2, volume));
      // Playback volume via audio element (capped at 1.0)
      peer.audioElement.volume = Math.min(1, clamped);
      // Keep gainNode in sync for analyser-based speaking detection
      peer.gainNode.gain.value = clamped;
    }
  }

  /** Remove a specific peer */
  removePeer(userId: string) {
    const peer = this.peers.get(userId);
    if (!peer) return;

    peer.pc.close();
    peer.audioElement.pause();
    peer.audioElement.srcObject = null;
    peer.audioElement.remove();
    this.peers.delete(userId);

    const timer = this.speakingTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      this.speakingTimers.delete(userId);
    }

    const iceTimer = this.iceRestartTimers.get(userId);
    if (iceTimer) {
      clearTimeout(iceTimer);
      this.iceRestartTimers.delete(userId);
    }

    this.onPeerDisconnected?.(userId);
  }

  // ─── Video Methods ────────────────────────────────────────

  /** Start camera and add video track to all peer connections */
  async startCamera(quality: VideoQuality = 'medium'): Promise<MediaStream> {
    if (!navigator.mediaDevices) {
      throw new Error('navigator.mediaDevices unavailable (non-secure context)');
    }
    this.videoQuality = quality;
    const constraints: MediaStreamConstraints = {
      video: VIDEO_CONSTRAINTS[quality],
      audio: false,
    };

    this.localVideoStream = await navigator.mediaDevices.getUserMedia(constraints);
    const videoTrack = this.localVideoStream.getVideoTracks()[0];

    // Add video track to all existing peer connections
    for (const [, peer] of this.peers) {
      peer.pc.addTrack(videoTrack, this.localVideoStream);
      // Renegotiate
      applyVideoOptimizations(peer.pc);
    }

    // Renegotiate with all peers (send new offers)
    await this.renegotiateAllPeers();

    return this.localVideoStream;
  }

  /** Stop camera and remove video track from all peers */
  stopCamera() {
    if (!this.localVideoStream) return;

    for (const track of this.localVideoStream.getVideoTracks()) {
      track.stop();

      // Remove from all peer connections
      for (const [, peer] of this.peers) {
        const sender = peer.pc.getSenders().find((s) => s.track === track);
        if (sender) {
          peer.pc.removeTrack(sender);
        }
      }
    }

    this.localVideoStream = null;
    this.renegotiateAllPeers();
  }

  /** Start screen sharing */
  async startScreenShare(): Promise<MediaStream> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      throw new Error(
        !window.isSecureContext
          ? 'INSECURE_CONTEXT: 화면 공유는 HTTPS 또는 localhost에서만 사용 가능합니다.'
          : 'navigator.mediaDevices.getDisplayMedia unavailable'
      );
    }
    this.localScreenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: false,
    });

    const screenTrack = this.localScreenStream.getVideoTracks()[0];

    // Handle user stopping screen share via browser UI
    screenTrack.onended = () => {
      this.stopScreenShare();
      this.onScreenShareStopped?.();
    };

    // If camera is on, replace camera track with screen track
    if (this.localVideoStream) {
      const cameraTrack = this.localVideoStream.getVideoTracks()[0];
      for (const [, peer] of this.peers) {
        const sender = peer.pc.getSenders().find((s) => s.track === cameraTrack);
        if (sender) {
          sender.replaceTrack(screenTrack);
        }
      }
    } else {
      // Add screen track as new track
      for (const [, peer] of this.peers) {
        peer.pc.addTrack(screenTrack, this.localScreenStream);
      }
      await this.renegotiateAllPeers();
    }

    return this.localScreenStream;
  }

  /** Stop screen sharing */
  stopScreenShare() {
    if (!this.localScreenStream) return;

    const screenTrack = this.localScreenStream.getVideoTracks()[0];

    if (this.localVideoStream) {
      // Restore camera track
      const cameraTrack = this.localVideoStream.getVideoTracks()[0];
      for (const [, peer] of this.peers) {
        const sender = peer.pc.getSenders().find((s) => s.track === screenTrack);
        if (sender && cameraTrack) {
          sender.replaceTrack(cameraTrack);
        }
      }
    } else {
      // Remove screen track
      for (const [, peer] of this.peers) {
        const sender = peer.pc.getSenders().find((s) => s.track === screenTrack);
        if (sender) {
          peer.pc.removeTrack(sender);
        }
      }
      this.renegotiateAllPeers();
    }

    for (const track of this.localScreenStream.getTracks()) {
      track.stop();
    }
    this.localScreenStream = null;
  }

  /** Get the local video/screen stream */
  getLocalVideoStream(): MediaStream | null {
    return this.localScreenStream || this.localVideoStream;
  }

  /** Check if camera is active */
  get isCameraActive(): boolean {
    return this.localVideoStream !== null && this.localVideoStream.getVideoTracks().some((t) => t.readyState === 'live');
  }

  /** Check if screen share is active */
  get isScreenShareActive(): boolean {
    return this.localScreenStream !== null;
  }

  /** Renegotiate with all connected peers */
  private async renegotiateAllPeers() {
    for (const [userId, peer] of this.peers) {
      try {
        // Wait for stable signaling state before creating offer
        if (peer.pc.signalingState !== 'stable') {
          console.warn(`[WebRTC] renegotiate: skipping ${userId}, signalingState=${peer.pc.signalingState}, waiting...`);
          await new Promise<void>((resolve) => {
            const check = () => {
              if (peer.pc.signalingState === 'stable') {
                peer.pc.removeEventListener('signalingstatechange', check);
                resolve();
              }
            };
            peer.pc.addEventListener('signalingstatechange', check);
            // Timeout fallback
            setTimeout(() => {
              peer.pc.removeEventListener('signalingstatechange', check);
              resolve();
            }, 3000);
          });
        }
        console.log(`[WebRTC] renegotiateAllPeers: creating offer for ${userId}, signalingState=${peer.pc.signalingState}`);
        applyVideoOptimizations(peer.pc);
        const offer = await peer.pc.createOffer();
        offer.sdp = optimizeSdp(offer.sdp || '');
        await peer.pc.setLocalDescription(offer);
        console.log(`[WebRTC] renegotiateAllPeers: offer sent to ${userId}, sdp has video=${offer.sdp?.includes('m=video') ?? false}`);
        this.onSignal?.(userId, 'offer', { type: offer.type, sdp: offer.sdp });
      } catch (err) {
        console.warn('Renegotiation failed for', userId, err);
      }
    }
  }

  /** Attempt ICE restart when peer connection enters 'disconnected' state.
   *  Waits 3 seconds to allow natural recovery before sending a new offer with iceRestart. */
  private attemptIceRestart(remoteUserId: string) {
    if (this.iceRestartTimers.has(remoteUserId)) return;

    console.log(`[WebRTC] Scheduling ICE restart for ${remoteUserId} in 3s...`);

    const timer = setTimeout(async () => {
      this.iceRestartTimers.delete(remoteUserId);

      const peer = this.peers.get(remoteUserId);
      if (!peer) return;

      if (peer.pc.connectionState === 'connected') {
        console.log(`[WebRTC] ${remoteUserId} reconnected before ICE restart`);
        return;
      }

      if (peer.pc.connectionState === 'failed' || peer.pc.connectionState === 'closed') {
        console.log(`[WebRTC] ${remoteUserId} connection ${peer.pc.connectionState}, skipping restart`);
        return;
      }

      console.log(`[WebRTC] Attempting ICE restart for ${remoteUserId}`);
      try {
        const offer = await peer.pc.createOffer({ iceRestart: true });
        await peer.pc.setLocalDescription(offer);
        this.onSignal?.(remoteUserId, 'offer', peer.pc.localDescription!.toJSON());
      } catch (err) {
        console.error(`[WebRTC] ICE restart failed for ${remoteUserId}:`, err);
      }
    }, 3000);

    this.iceRestartTimers.set(remoteUserId, timer);
  }

  /** Destroy all connections and release media */
  destroy() {
    // Stop speaking detection loop
    if (this.speakingInterval) {
      clearInterval(this.speakingInterval);
      this.speakingInterval = null;
    }

    // Clear ICE restart timers
    for (const timer of this.iceRestartTimers.values()) clearTimeout(timer);
    this.iceRestartTimers.clear();

    // Close all peer connections
    for (const [userId] of this.peers) {
      this.removePeer(userId);
    }

    // Release local stream (both raw and processed)
    if (this.rawLocalStream) {
      for (const track of this.rawLocalStream.getTracks()) {
        track.stop();
      }
      this.rawLocalStream = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    // Cleanup local speaking detection and noise gate
    this.localAnalyser = null;
    this.localIsSpeaking = false;
    this.noiseGateNode = null;
    this.processedDestination = null;
    if (this.localSpeakingTimer) {
      clearTimeout(this.localSpeakingTimer);
      this.localSpeakingTimer = null;
    }

    // Release video streams
    if (this.localVideoStream) {
      for (const track of this.localVideoStream.getTracks()) track.stop();
      this.localVideoStream = null;
    }
    if (this.localScreenStream) {
      for (const track of this.localScreenStream.getTracks()) track.stop();
      this.localScreenStream = null;
    }

    // Close audio context
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }

    for (const timer of this.speakingTimers.values()) {
      clearTimeout(timer);
    }
    this.speakingTimers.clear();
  }

  /** Get the set of connected peer user IDs */
  getConnectedPeers(): string[] {
    return Array.from(this.peers.keys());
  }

  // ─── Private ────────────────────────────────────────────

  private getAudioContext(): AudioContext {
    if (!this.audioContext) {
      try {
        this.audioContext = new AudioContext({ sampleRate: 48000 });
        console.log('[WebRTC] AudioContext created, state:', this.audioContext.state);
      } catch (err) {
        console.error('[WebRTC] Failed to create AudioContext:', err);
        throw err;
      }
    }
    // Resume if suspended (Chrome/Electron autoplay policy)
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume().catch((err) => {
        console.error('[WebRTC] AudioContext.resume() failed:', err);
      });
    }
    return this.audioContext;
  }

  private createPeerConnection(remoteUserId: string): RTCPeerConnection {
    // Clean up existing connection
    const existing = this.peers.get(remoteUserId);
    if (existing) {
      existing.pc.close();
      existing.audioElement.pause();
      existing.audioElement.srcObject = null;
      existing.audioElement.remove();
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    });

    const ctx = this.getAudioContext();
    const gainNode = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.5;

    const audioElement = document.createElement('audio');
    audioElement.autoplay = true;
    audioElement.style.display = 'none';
    document.body.appendChild(audioElement);

    // Set output device if specified
    if (this.outputDeviceId && typeof audioElement.setSinkId === 'function') {
      audioElement.setSinkId(this.outputDeviceId).catch(() => {});
    }

    if (this.isDeafened) {
      audioElement.muted = true;
    }

    const peerState: PeerState = {
      pc,
      audioElement,
      gainNode,
      analyser,
      isSpeaking: false,
    };
    this.peers.set(remoteUserId, peerState);

    // ICE gathering state diagnostics
    pc.onicegatheringstatechange = () => {
      console.log(`[WebRTC] ICE gathering state (${remoteUserId}):`, pc.iceGatheringState);
    };

    // ICE connection state (separate from connectionState)
    pc.oniceconnectionstatechange = () => {
      console.log(`[WebRTC] ICE connection state (${remoteUserId}):`, pc.iceConnectionState);
    };

    // Handle ICE candidates with type logging
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log(`[WebRTC] ICE candidate (${remoteUserId}):`, {
          type: event.candidate.type,
          protocol: event.candidate.protocol,
        });
        this.onSignal?.(remoteUserId, 'ice-candidate', event.candidate.toJSON());
      }
    };

    // Handle remote tracks (audio + video)
    pc.ontrack = (event) => {
      console.log(`[WebRTC] ontrack (${remoteUserId}): kind=${event.track.kind}, streams=${event.streams.length}, trackId=${event.track.id}`);
      let stream = event.streams[0];
      // Fallback: create stream from track if event.streams is empty (renegotiation quirk)
      if (!stream) {
        console.warn(`[WebRTC] ontrack: no stream in event.streams for ${remoteUserId}, creating from track`);
        stream = new MediaStream([event.track]);
      }

      if (event.track.kind === 'audio') {
        audioElement.srcObject = stream;

        // Ensure AudioContext is running (Electron may suspend it)
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        // Force play (Electron/Chrome autoplay policy)
        audioElement.play().catch(() => {});

        // Set up Web Audio pipeline for analysis ONLY (speaking detection + volume metering).
        // Audio playback goes through audioElement only — do NOT connect to ctx.destination
        // to prevent double-playback echo/reverb.
        try {
          const source = ctx.createMediaStreamSource(stream);
          source.connect(gainNode);
          gainNode.connect(analyser);
          // analyser is a dead-end (no destination) — still receives data for speaking detection
        } catch (err) {
          console.warn('[WebRTC] Web Audio setup error:', err);
        }

        this.startSpeakingDetection();
      } else if (event.track.kind === 'video') {
        // Notify about remote video stream
        this.onRemoteVideoStream?.(remoteUserId, stream);

        // Handle track removal
        event.track.onended = () => {
          this.onRemoteVideoStream?.(remoteUserId, null);
        };
      }
    };

    // Connection state monitoring with diagnostics
    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Connection state (${remoteUserId}):`, pc.connectionState);
      switch (pc.connectionState) {
        case 'connected':
          this.onPeerConnected?.(remoteUserId);
          break;
        case 'disconnected':
          // Temporary disconnect — attempt ICE restart
          this.attemptIceRestart(remoteUserId);
          break;
        case 'failed':
          console.error(`[WebRTC] Connection FAILED for ${remoteUserId}`);
          this.onPeerDisconnected?.(remoteUserId);
          break;
        case 'closed':
          this.onPeerDisconnected?.(remoteUserId);
          break;
      }
    };

    return pc;
  }

  /** Speaking detection using AnalyserNode (both remote peers and local mic).
   *  Uses setInterval instead of requestAnimationFrame so detection continues
   *  even when the Electron window is minimized or backgrounded. */
  private startSpeakingDetection() {
    if (this.speakingInterval) return; // Already running

    const SPEAKING_THRESHOLD = 15; // Amplitude threshold (0-128 range)
    const SPEAKING_OFF_DELAY = 300; // ms to wait before marking as not speaking
    const DETECT_INTERVAL = 50; // ~20 fps, sufficient for voice activity detection

    const detect = () => {
      // Detect remote peer speaking
      for (const [userId, peer] of this.peers) {
        const bufferLength = peer.analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        peer.analyser.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / bufferLength;

        const wasSpeaking = peer.isSpeaking;

        if (avg > SPEAKING_THRESHOLD) {
          peer.isSpeaking = true;
          const timer = this.speakingTimers.get(userId);
          if (timer) {
            clearTimeout(timer);
            this.speakingTimers.delete(userId);
          }
          if (!wasSpeaking) {
            this.onSpeakingChange?.(userId, true);
          }
        } else if (wasSpeaking && !this.speakingTimers.has(userId)) {
          const timer = window.setTimeout(() => {
            const p = this.peers.get(userId);
            if (p) {
              p.isSpeaking = false;
              this.onSpeakingChange?.(userId, false);
            }
            this.speakingTimers.delete(userId);
          }, SPEAKING_OFF_DELAY);
          this.speakingTimers.set(userId, timer);
        }
      }

      // Detect local speaking (own microphone)
      if (this.localAnalyser && !this.isMuted) {
        const bufferLength = this.localAnalyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        this.localAnalyser.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / bufferLength;

        const wasSpeaking = this.localIsSpeaking;

        if (avg > SPEAKING_THRESHOLD) {
          this.localIsSpeaking = true;
          if (this.localSpeakingTimer) {
            clearTimeout(this.localSpeakingTimer);
            this.localSpeakingTimer = null;
          }
          if (!wasSpeaking) {
            this.onLocalSpeakingChange?.('local', true);
          }
        } else if (wasSpeaking && !this.localSpeakingTimer) {
          this.localSpeakingTimer = window.setTimeout(() => {
            this.localIsSpeaking = false;
            this.onLocalSpeakingChange?.('local', false);
            this.localSpeakingTimer = null;
          }, SPEAKING_OFF_DELAY);
        }

        // Noise gate control: open/close gate based on threshold
        if (this.noiseGateEnabled && this.noiseGateNode && this.audioContext) {
          const now = this.audioContext.currentTime;
          if (avg < this.noiseGateThreshold) {
            // Close gate smoothly (15ms release to reduce tail noise)
            this.noiseGateNode.gain.setTargetAtTime(0, now, 0.015);
          } else {
            // Open gate smoothly (5ms attack to avoid cutting speech onset)
            this.noiseGateNode.gain.setTargetAtTime(1, now, 0.005);
          }
        }
      } else if (this.localIsSpeaking && this.isMuted) {
        // If muted, stop speaking indicator immediately
        this.localIsSpeaking = false;
        this.onLocalSpeakingChange?.('local', false);
      }
    };

    this.speakingInterval = setInterval(detect, DETECT_INTERVAL);
  }
}
