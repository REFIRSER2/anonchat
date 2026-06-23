import { create } from 'zustand';
import type { VoiceChannel, VoiceParticipant } from '@anon-chat/shared';
import { getVoiceChannels, getIceServers, useAuthStore } from '@anon-chat/shared';
import { WebRTCManager } from './WebRTCManager';
import {
  playJoinSound,
  playLeaveSound,
  playMuteSound,
  playUnmuteSound,
  playDeafenSound,
  playUndeafenSound,
  playDisconnectSound,
} from './voiceSounds';

type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export type PanelKey = 'video' | 'whiteboard' | 'document';

export type MeetingTab = 'screen' | 'whiteboard' | 'document';

export interface VoiceChatMessage {
  id: string;
  userId: string;
  nickname: string;
  content: string;
  timestamp: number;
}

interface VoiceState {
  // Channel data
  channels: VoiceChannel[];
  currentRoomId: string | null;
  currentChannelId: string | null;
  connectionState: ConnectionState;
  connectionError: string | null;

  // Local state
  isMuted: boolean;
  isDeafened: boolean;
  speakingUsers: Set<string>;

  // Per-user volume (userId -> 0.0~2.0, default 1.0)
  peerVolumes: Record<string, number>;

  // Per-user mute (local mute, not affecting others)
  mutedPeers: Set<string>;

  // Video state
  isCameraOn: boolean;
  isScreenSharing: boolean;
  localVideoStream: MediaStream | null;
  remoteVideoStreams: Record<string, MediaStream>;

  // Audio device settings
  inputDeviceId: string | undefined;
  outputDeviceId: string | undefined;
  availableDevices: MediaDeviceInfo[];
  devicesReady: boolean;

  // Noise gate
  noiseGateEnabled: boolean;
  noiseGateThreshold: number; // 0-100 user scale

  // Echo cancellation (browser AEC — default ON)
  echoCancellation: boolean;

  // WebRTC manager instance
  rtcManager: WebRTCManager;

  // Actions
  initDevices: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  fetchChannels: (roomId: string) => Promise<void>;
  joinChannel: (channelId: string, roomId: string, nickname: string) => Promise<void>;
  leaveChannel: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setPeerVolume: (userId: string, volume: number) => void;
  togglePeerMute: (userId: string) => void;
  toggleCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  setInputDevice: (deviceId: string | undefined) => void;
  setOutputDevice: (deviceId: string | undefined) => void;
  setNoiseGate: (enabled: boolean, threshold: number) => void;
  setEchoCancellation: (enabled: boolean) => void;
  getInputLevel: () => number;

  // Socket event handlers
  onVoiceUserJoined: (channelId: string, participant: VoiceParticipant) => void;
  onVoiceUserLeft: (channelId: string, userId: string) => void;
  onVoiceStateUpdated: (channelId: string, userId: string, updates: { isMuted?: boolean; isDeafened?: boolean }) => void;
  onVoiceChannelCreated: (channel: VoiceChannel) => void;
  onVoiceChannelDeleted: (channelId: string) => void;
  onVoiceSignal: (fromUserId: string, channelId: string, type: 'offer' | 'answer' | 'ice-candidate', data: unknown) => void;
  onVoiceCameraToggled: (channelId: string, userId: string, isCameraOn: boolean) => void;
  onVoiceScreenToggled: (channelId: string, userId: string, isScreenSharing: boolean) => void;

  // Speaking state
  setSpeaking: (userId: string, isSpeaking: boolean) => void;

  // Panel visibility (persisted at layout level, not inside ChatPage)
  showVoicePanel: boolean;
  setShowVoicePanel: (show: boolean) => void;
  toggleVoicePanel: () => void;

  // Media panel (video/whiteboard/document side panel)
  showMediaPanel: boolean;
  activePanelKeys: Set<PanelKey>;
  setShowMediaPanel: (show: boolean) => void;
  toggleMediaPanel: () => void;
  togglePanelKey: (key: PanelKey) => void;

  // MeetingPanel state
  showMeetingPanel: boolean;
  meetingTab: MeetingTab;
  selectedScreenUserId: string | null;
  annotationMode: boolean;
  setShowMeetingPanel: (show: boolean) => void;
  setMeetingTab: (tab: MeetingTab) => void;
  setSelectedScreenUserId: (userId: string | null) => void;
  setAnnotationMode: (on: boolean) => void;

  // Voice chat overlay
  showVoiceChat: boolean;
  toggleVoiceChat: () => void;

  // Annotation overlay (Electron desktop overlay)
  annotationOverlayActive: boolean;
  setAnnotationOverlayActive: (active: boolean) => void;

  // Screen source picker (Electron only)
  showScreenPicker: boolean;
  setShowScreenPicker: (show: boolean) => void;

  // Voice chat messages
  voiceChatMessages: VoiceChatMessage[];
  addVoiceChatMessage: (msg: VoiceChatMessage) => void;
  clearVoiceChatMessages: () => void;

  // Cleanup
  reset: () => void;
}

const EMPTY_SPEAKING = new Set<string>();

// Emit function - will be set by ChatPage when socket is available
// Supports optional ack callback (3rd arg) for server acknowledgments
let emitVoice: ((event: string, data: unknown, callback?: Function) => void) | null = null;
export function setVoiceEmitter(fn: ((event: string, data: unknown, callback?: Function) => void) | null) {
  emitVoice = fn;
}
export function getVoiceEmitter() { return emitVoice; }

/** Broadcast voice state to Electron main process (tray + overlay).
 *  Called after toggleMute, toggleDeafen, joinChannel success, leaveChannel. */
function broadcastVoiceStatus() {
  const electronAPI = (window as any).electronAPI;
  if (!electronAPI?.voiceStatusUpdate) return;

  const { connectionState, isMuted, isDeafened, currentChannelId, channels } = useVoiceStore.getState();
  const channel = channels.find((ch) => ch.id === currentChannelId);
  const status = {
    connected: connectionState === 'connected',
    channelName: channel?.name || null,
    muted: isMuted,
    deafened: isDeafened,
  };
  electronAPI.voiceStatusUpdate(status);

  // Also broadcast to other windows (overlay etc.)
  electronAPI.broadcastDataUpdate?.({
    type: 'voice-status',
    ...status,
    participants: channel?.participants || [],
    speakingUserIds: Array.from(useVoiceStore.getState().speakingUsers),
  });
}

/** Debounced speaking state broadcast to overlay (fires frequently, throttle to ~150ms). */
let _speakingBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
function broadcastSpeakingState() {
  if (_speakingBroadcastTimer) return; // Already scheduled
  _speakingBroadcastTimer = setTimeout(() => {
    _speakingBroadcastTimer = null;
    const electronAPI = (window as any).electronAPI;
    if (!electronAPI?.broadcastDataUpdate) return;
    const { connectionState, currentChannelId, speakingUsers } = useVoiceStore.getState();
    if (connectionState !== 'connected' || !currentChannelId) return;
    electronAPI.broadcastDataUpdate({
      type: 'voice-speaking',
      speakingUserIds: Array.from(speakingUsers),
    });
  }, 150);
}

/** PTT mode — loaded from Electron config, updated by settings page */
let pttMode: 'toggle' | 'hold' = 'hold';

/** Update the PTT mode (called from settings page when user changes mode) */
export function setPttMode(mode: 'toggle' | 'hold') {
  pttMode = mode;
}

/** Initialize Push-to-Talk listener for Electron. Call once at app startup. */
export function initPushToTalk() {
  const electronAPI = (window as any).electronAPI;
  if (!electronAPI?.onPttKeyDown) return;

  // Load initial mode from Electron config
  electronAPI.pttGetConfig?.().then((config: any) => {
    if (config?.mode) pttMode = config.mode;
  });

  electronAPI.onPttKeyDown(() => {
    const state = useVoiceStore.getState();
    if (!state.currentChannelId || state.connectionState !== 'connected') return;

    if (pttMode === 'toggle') {
      state.toggleMute();
    } else {
      // Hold mode: key down → unmute
      if (state.isMuted) {
        state.toggleMute(); // unmute
      }
    }
  });

  electronAPI.onPttKeyUp(() => {
    const state = useVoiceStore.getState();
    if (!state.currentChannelId || state.connectionState !== 'connected') return;

    if (pttMode === 'hold') {
      // Hold mode: key up → mute
      if (!state.isMuted) {
        state.toggleMute(); // mute
      }
    }
    // Toggle mode: keyup does nothing
  });
}

/** Initialize tray voice command listeners for Electron. Call once at app startup. */
export function initTrayVoiceCommands() {
  const electronAPI = (window as any).electronAPI;
  if (!electronAPI) return;

  electronAPI.onVoiceToggleMute?.(() => {
    const state = useVoiceStore.getState();
    if (state.currentChannelId && state.connectionState === 'connected') {
      state.toggleMute();
    }
  });

  electronAPI.onVoiceToggleDeafen?.(() => {
    const state = useVoiceStore.getState();
    if (state.currentChannelId && state.connectionState === 'connected') {
      state.toggleDeafen();
    }
  });

  electronAPI.onVoiceDisconnect?.(() => {
    const state = useVoiceStore.getState();
    if (state.currentChannelId) {
      state.leaveChannel();
    }
  });

  // Listen for voice commands from overlay window (via broadcastDataUpdate)
  electronAPI.onDataUpdate?.((payload: any) => {
    if (payload?.type !== 'voice-command') return;
    const state = useVoiceStore.getState();
    if (payload.command === 'toggle-mute' && state.currentChannelId && state.connectionState === 'connected') {
      state.toggleMute();
    }
    if (payload.command === 'toggle-deafen' && state.currentChannelId && state.connectionState === 'connected') {
      state.toggleDeafen();
    }
    if (payload.command === 'disconnect' && state.currentChannelId) {
      state.leaveChannel();
    }
  });
}

/** Wire up WebRTC callbacks on a manager instance.
 *  Uses module-level emitVoice directly so callbacks always reference
 *  the current emitter (not a stale null captured at store creation). */
function wireRtcCallbacks(
  mgr: WebRTCManager,
  getState: () => VoiceState,
  setState: (partial: Partial<VoiceState>) => void,
) {
  mgr.onSignal = (targetUserId, type, data) => {
    const { currentChannelId } = getState();
    if (!currentChannelId || !emitVoice) return;
    emitVoice('voice:signal', { targetUserId, channelId: currentChannelId, type, data });
  };
  mgr.onSpeakingChange = (userId, isSpeaking) => {
    getState().setSpeaking(userId, isSpeaking);
  };
  mgr.onLocalSpeakingChange = (_: string, isSpeaking: boolean) => {
    const myUserId = useAuthStore.getState().user?.id;
    if (myUserId) getState().setSpeaking(myUserId, isSpeaking);
  };
  mgr.onRemoteVideoStream = (userId: string, stream: MediaStream | null) => {
    console.log('[VoiceStore] onRemoteVideoStream:', { userId, hasStream: !!stream, trackCount: stream?.getTracks().length });
    const state = getState();
    const remoteVideoStreams = { ...state.remoteVideoStreams };
    if (stream) {
      remoteVideoStreams[userId] = stream;
    } else {
      delete remoteVideoStreams[userId];
    }
    setState({ remoteVideoStreams });
  };
  mgr.onPeerDisconnected = (userId) => {
    mgr.removePeer(userId);
  };
  mgr.onScreenShareStopped = () => {
    const { currentChannelId } = getState();
    setState({ isScreenSharing: false, localVideoStream: mgr.getLocalVideoStream() });
    if (currentChannelId && emitVoice) {
      emitVoice('voice:screen-toggle', { channelId: currentChannelId, isScreenSharing: false });
    }
  };
}

export const useVoiceStore = create<VoiceState>((set, get) => {
  const rtcManager = new WebRTCManager();
  wireRtcCallbacks(rtcManager, get, set);

  // Restore saved device IDs from localStorage
  const savedInputDevice = localStorage.getItem('anonchat_voice_input_device') || undefined;
  const savedOutputDevice = localStorage.getItem('anonchat_voice_output_device') || undefined;

  // Restore echo cancellation setting
  const savedEchoCancellation = localStorage.getItem('anonchat_voice_echo_cancellation') !== 'false';
  rtcManager.setEchoCancellation(savedEchoCancellation);

  return {
    channels: [],
    currentRoomId: null,
    currentChannelId: null,
    connectionState: 'disconnected',
    connectionError: null,
    isMuted: false,
    isDeafened: false,
    speakingUsers: EMPTY_SPEAKING,
    peerVolumes: {},
    mutedPeers: new Set<string>(),
    isCameraOn: false,
    isScreenSharing: false,
    localVideoStream: null,
    remoteVideoStreams: {},
    inputDeviceId: savedInputDevice,
    outputDeviceId: savedOutputDevice,
    availableDevices: [],
    devicesReady: false,
    noiseGateEnabled: localStorage.getItem('anonchat_voice_noisegate_enabled') === 'true',
    noiseGateThreshold: parseInt(localStorage.getItem('anonchat_voice_noisegate_threshold') || '30', 10),
    echoCancellation: localStorage.getItem('anonchat_voice_echo_cancellation') !== 'false', // default ON
    rtcManager,

    // Pre-acquire mic permission and enumerate devices (Discord-like behavior).
    // Call once at app startup so device labels are available everywhere.
    // Strategy: Electron IPC first (native), then Web API fallback.
    initDevices: async () => {
      if (get().devicesReady) return; // Already initialized
      // Mark as ready immediately to prevent concurrent calls
      set({ devicesReady: true });

      const electronAPI = (window as any).electronAPI;
      const isElectron = !!electronAPI?.isElectron;

      console.log('[VoiceStore] initDevices starting:', {
        isElectron,
        hasMediaDevices: !!navigator.mediaDevices,
        isSecureContext: window.isSecureContext,
        origin: window.location.origin,
        protocol: window.location.protocol,
      });

      // ── Strategy 1: Direct Web API (works when origin is secure) ──
      if (navigator.mediaDevices) {
        let micGranted = false;
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const audioTracks = tempStream.getAudioTracks();
          if (audioTracks.length === 0) {
            console.warn('[VoiceStore] getUserMedia returned stream with no audio tracks');
          } else {
            console.log('[VoiceStore] getUserMedia success:', audioTracks[0].label, 'state:', audioTracks[0].readyState);
          }
          tempStream.getTracks().forEach((t) => t.stop());
          micGranted = audioTracks.length > 0;
        } catch (err) {
          console.warn('[VoiceStore] getUserMedia failed:', err);
          try {
            const tempStream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            });
            const audioTracks = tempStream.getAudioTracks();
            tempStream.getTracks().forEach((t) => t.stop());
            micGranted = audioTracks.length > 0;
          } catch {
            console.warn('[VoiceStore] getUserMedia fallback also failed');
          }
        }

        if (micGranted) {
          await get().refreshDevices();
          console.log(`[VoiceStore] initDevices (Web API): devices=${get().availableDevices.length}`);
        }
      }

      // ── Strategy 2: Electron IPC fallback (file:// hidden window, always secure) ──
      if (get().availableDevices.length === 0 && isElectron && electronAPI.getAudioDevices) {
        console.log('[VoiceStore] Web API returned no devices, trying Electron IPC fallback...');
        try {
          const result = await electronAPI.getAudioDevices();
          if (result?.success && result.devices?.length > 0) {
            const audioDevices = result.devices as Array<{
              deviceId: string; kind: string; label: string; groupId: string;
            }>;
            set({ availableDevices: audioDevices as unknown as MediaDeviceInfo[] });
            console.log(`[VoiceStore] initDevices (Electron IPC): ${audioDevices.length} devices`,
              audioDevices.map((d) => `${d.kind}: ${d.label || d.deviceId.slice(0, 8)}`),
            );
          } else {
            console.warn('[VoiceStore] Electron IPC also returned no devices:', result);
          }
        } catch (err) {
          console.warn('[VoiceStore] Electron IPC getAudioDevices failed:', err);
        }
      }

      // ── Log final result ──
      const devices = get().availableDevices;
      if (devices.length === 0) {
        console.error(
          '[VoiceStore] No audio devices found!',
          !navigator.mediaDevices ? 'navigator.mediaDevices is undefined (non-secure context).' : '',
          `isSecureContext=${window.isSecureContext}, origin=${window.location.origin}`,
          isElectron ? 'Electron IPC fallback also returned empty.' : '',
        );
      } else {
        console.log(`[VoiceStore] initDevices complete: ${devices.length} devices`,
          devices.map((d: any) => `${d.kind}: ${d.label || d.deviceId?.slice(0, 8)}`),
        );
      }

      // Listen for device hot-plug/unplug with auto-switch
      if (navigator.mediaDevices) {
        navigator.mediaDevices.addEventListener('devicechange', async () => {
          const prevDevices = get().availableDevices;
          await get().refreshDevices();
          const newDevices = get().availableDevices;

          const { inputDeviceId, outputDeviceId, currentChannelId, rtcManager } = get();

          // Auto-switch input if current device was removed
          if (inputDeviceId && currentChannelId) {
            const inputStillExists = newDevices.some(
              (d: any) => d.kind === 'audioinput' && d.deviceId === inputDeviceId,
            );
            if (!inputStillExists) {
              console.warn('[VoiceStore] Input device disconnected, switching to default');
              rtcManager.setInputDevice(undefined);
              set({ inputDeviceId: undefined });
              localStorage.removeItem('anonchat_voice_input_device');
              try {
                await rtcManager.reacquireMicrophone();
              } catch (err) {
                console.error('[VoiceStore] Failed to re-acquire mic after device change:', err);
              }
            }
          }

          // Auto-switch output if current device was removed
          if (outputDeviceId) {
            const outputStillExists = newDevices.some(
              (d: any) => d.kind === 'audiooutput' && d.deviceId === outputDeviceId,
            );
            if (!outputStillExists) {
              console.warn('[VoiceStore] Output device disconnected, switching to default');
              rtcManager.setOutputDevice(undefined);
              set({ outputDeviceId: undefined });
              localStorage.removeItem('anonchat_voice_output_device');
            }
          }

          // Log device changes for debugging
          const newInputs = newDevices.filter(
            (d: any) => d.kind === 'audioinput' && !prevDevices.some((p: any) => p.deviceId === d.deviceId),
          );
          const removedInputs = prevDevices.filter(
            (d: any) => d.kind === 'audioinput' && !newDevices.some((n: any) => n.deviceId === d.deviceId),
          );
          if (newInputs.length > 0) {
            console.log('[VoiceStore] New audio devices:', newInputs.map((d: any) => d.label));
          }
          if (removedInputs.length > 0) {
            console.log('[VoiceStore] Removed audio devices:', removedInputs.map((d: any) => d.label));
          }
        });
      }
    },

    refreshDevices: async () => {
      const electronAPI = (window as any).electronAPI;

      // Try Electron IPC first
      if (electronAPI?.isElectron && electronAPI.getAudioDevices) {
        try {
          const result = await electronAPI.getAudioDevices();
          if (result?.success && result.devices?.length > 0) {
            set({ availableDevices: result.devices as unknown as MediaDeviceInfo[] });
            return;
          }
        } catch {
          // Fall through to web API
        }
      }

      // Web API fallback
      if (!navigator.mediaDevices?.enumerateDevices) return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioDevices = devices.filter(
          (d) =>
            (d.kind === 'audioinput' || d.kind === 'audiooutput') &&
            d.deviceId !== '',
        );
        set({ availableDevices: audioDevices });
      } catch (err) {
        console.warn('[VoiceStore] enumerateDevices failed:', err);
      }
    },

    fetchChannels: async (roomId: string) => {
      try {
        const res = await getVoiceChannels(roomId);
        set({ channels: res.data, currentRoomId: roomId });
      } catch (err) {
        console.error('Failed to fetch voice channels:', err);
      }
    },

    joinChannel: async (channelId: string, _roomId: string, nickname: string) => {
      const { currentChannelId, peerVolumes, inputDeviceId, outputDeviceId } = get();

      // Guard: emitVoice must be set (ChatPage sets it when socket is available)
      if (!emitVoice) {
        console.error('[VoiceStore] Cannot join voice channel: voice emitter not set');
        return;
      }

      // Leave current channel if any
      if (currentChannelId) {
        get().leaveChannel();
      }

      // Re-get the manager AFTER potential leaveChannel (which destroys old and creates new)
      const mgr = get().rtcManager;

      // Set connecting state IMMEDIATELY for UI feedback ("연결 중...")
      set({ connectionState: 'connecting', connectionError: null, currentChannelId: channelId });

      const isElectronEnv = !!(window as any).electronAPI?.isElectron;
      console.log('[VoiceStore] joinChannel start:', {
        channelId,
        nickname,
        isElectron: isElectronEnv,
        hasMediaDevices: !!navigator.mediaDevices,
        secureContext: window.isSecureContext,
        origin: window.location.origin,
        inputDeviceId,
        outputDeviceId,
      });

      try {
        // Get ICE servers
        console.log('[VoiceStore] Fetching ICE servers...');
        const iceRes = await getIceServers();
        mgr.setIceServers(iceRes.data.iceServers);
        console.log('[VoiceStore] ICE servers set:', iceRes.data.iceServers.length, 'servers');

        // Apply device settings
        if (inputDeviceId) mgr.setInputDevice(inputDeviceId);
        if (outputDeviceId) mgr.setOutputDevice(outputDeviceId);

        // Apply noise gate settings
        const { noiseGateEnabled, noiseGateThreshold } = get();
        mgr.setNoiseGate(noiseGateEnabled, noiseGateThreshold);

        // Acquire microphone (non-fatal: join as listener if mic fails)
        let micFailed = false;
        try {
          console.log('[VoiceStore] Acquiring microphone...');
          await mgr.acquireMicrophone();
          console.log('[VoiceStore] Microphone acquired successfully');
        } catch (micErr: any) {
          console.warn('[VoiceStore] acquireMicrophone failed (attempt 1):', micErr?.message || micErr);

          // In Electron, try IPC to unlock permission then retry
          const eAPI = (window as any).electronAPI;
          if (eAPI?.requestMicPermission) {
            console.log('[VoiceStore] Attempting Electron IPC mic permission...');
            try {
              const perm = await eAPI.requestMicPermission();
              if (perm?.granted) {
                console.log('[VoiceStore] Electron IPC mic permission granted, retrying acquireMicrophone...');
                try {
                  await mgr.acquireMicrophone();
                  console.log('[VoiceStore] Microphone acquired on retry');
                  micFailed = false;
                } catch (retryErr: any) {
                  console.error('[VoiceStore] acquireMicrophone retry failed:', retryErr?.message || retryErr);
                  micFailed = true;
                }
              } else {
                console.warn('[VoiceStore] Electron IPC mic permission denied:', perm?.reason);
                micFailed = true;
              }
            } catch (ipcErr) {
              console.error('[VoiceStore] Electron IPC requestMicPermission failed:', ipcErr);
              micFailed = true;
            }
          } else {
            micFailed = true;
          }
        }

        // If mic failed, auto-mute so the user knows they have no mic
        if (micFailed) {
          console.warn('[VoiceStore] Joining channel as listener (mic unavailable)');
          set({ isMuted: true });
        }

        // Apply saved peer volumes
        for (const [userId, vol] of Object.entries(peerVolumes)) {
          mgr.setPeerVolume(userId, vol);
        }

        // Re-check emitter (might have been cleared during async operations)
        const emitter = emitVoice;
        if (!emitter) {
          console.error('[VoiceStore] Voice emitter was cleared during join preparation');
          set({ connectionState: 'error', connectionError: 'Socket disconnected', currentChannelId: null });
          return;
        }

        // Emit join event with ack callback to receive existing participants + self data
        let ackReceived = false;
        console.log('[VoiceStore] Emitting voice:join...', { channelId, nickname });

        // Timeout to prevent hanging in 'connecting' state if ack never arrives
        const ackTimeout = setTimeout(() => {
          if (!ackReceived) {
            console.error('[VoiceStore] Voice join ack timeout (15s)');
            const s = get();
            if (s.connectionState === 'connecting' && s.currentChannelId === channelId) {
              set({ connectionState: 'error', connectionError: 'Connection timeout', currentChannelId: null });
            }
          }
        }, 15000);

        emitter('voice:join', { channelId, nickname }, (ack: {
          success: boolean;
          participants?: Array<{ userId: string }>;
          self?: VoiceParticipant;
          error?: string;
        }) => {
          ackReceived = true;
          clearTimeout(ackTimeout);
          console.log('[VoiceStore] voice:join ack received:', ack);

          // Guard: if we navigated away or left during the ack round-trip, ignore
          const current = get();
          if (current.currentChannelId !== channelId) {
            console.warn('[VoiceStore] Channel changed during ack round-trip, ignoring ack');
            return;
          }

          if (ack?.success) {
            set({ connectionState: 'connected', connectionError: null });
            playJoinSound();
            console.log('[VoiceStore] Voice channel joined successfully, participants:', ack.participants?.length || 0);

            // Add self to local channel participant list for immediate UI update
            if (ack.self) {
              set((state) => ({
                channels: state.channels.map((ch) => {
                  if (ch.id !== channelId) return ch;
                  if (ch.participants.some((p) => p.userId === ack.self!.userId)) return ch;
                  return { ...ch, participants: [...ch.participants, ack.self!] };
                }),
              }));
            }

            // Create WebRTC offers to all existing participants (use fresh manager ref)
            const currentMgr = get().rtcManager;
            if (ack.participants && ack.participants.length > 0) {
              for (const p of ack.participants) {
                currentMgr.createOffer(p.userId).catch((err) =>
                  console.error('Failed to create offer for', p.userId, err),
                );
              }
            }

            broadcastVoiceStatus();
          } else {
            console.error('[VoiceStore] Voice join failed:', ack?.error);
            set({ connectionState: 'error', connectionError: ack?.error || 'Join failed', currentChannelId: null });
          }
        });
      } catch (err: any) {
        console.error('[VoiceStore] Failed to join voice channel:', err);
        set({ connectionState: 'error', connectionError: err?.message || 'Unknown error', currentChannelId: null });
      }
    },

    leaveChannel: () => {
      const { rtcManager: mgr, currentChannelId } = get();
      const myUserId = useAuthStore.getState().user?.id;

      if (currentChannelId && emitVoice) {
        emitVoice('voice:leave', { channelId: currentChannelId });
        playDisconnectSound();
      }

      // Remove self from local channel participant list immediately
      if (currentChannelId && myUserId) {
        set((state) => ({
          channels: state.channels.map((ch) => {
            if (ch.id !== currentChannelId) return ch;
            return { ...ch, participants: ch.participants.filter((p) => p.userId !== myUserId) };
          }),
        }));
      }

      mgr.destroy();
      set({
        currentChannelId: null,
        connectionState: 'disconnected',
        connectionError: null,
        isMuted: false,
        isDeafened: false,
        isCameraOn: false,
        isScreenSharing: false,
        localVideoStream: null,
        remoteVideoStreams: {},
        speakingUsers: EMPTY_SPEAKING,
        showMediaPanel: false,
        activePanelKeys: new Set<PanelKey>(['video']),
        showMeetingPanel: false,
        meetingTab: 'screen' as MeetingTab,
        selectedScreenUserId: null,
        annotationMode: false,
        showVoiceChat: false,
        annotationOverlayActive: false,
        showScreenPicker: false,
        voiceChatMessages: [],
      });

      // Recreate the manager for future use
      const newMgr = new WebRTCManager();
      wireRtcCallbacks(newMgr, get, set);
      set({ rtcManager: newMgr });

      broadcastVoiceStatus();
    },

    toggleMute: () => {
      const { isMuted, rtcManager: mgr, currentChannelId } = get();
      const newMuted = !isMuted;
      mgr.setMuted(newMuted);
      set({ isMuted: newMuted });
      if (newMuted) playMuteSound(); else playUnmuteSound();
      if (currentChannelId) {
        emitVoice?.('voice:mute', { channelId: currentChannelId, isMuted: newMuted });
      }
      broadcastVoiceStatus();
    },

    toggleDeafen: () => {
      const { isDeafened, rtcManager: mgr, currentChannelId } = get();
      const newDeafened = !isDeafened;
      mgr.setDeafened(newDeafened);
      set({ isDeafened: newDeafened });
      if (newDeafened) playDeafenSound(); else playUndeafenSound();
      if (currentChannelId) {
        emitVoice?.('voice:deafen', { channelId: currentChannelId, isDeafened: newDeafened });
      }
      broadcastVoiceStatus();
    },

    setPeerVolume: (userId: string, volume: number) => {
      const { rtcManager: mgr, peerVolumes, mutedPeers } = get();
      // If peer is muted by user, don't apply volume change to gain node
      if (!mutedPeers.has(userId)) {
        mgr.setPeerVolume(userId, volume);
      }
      set({ peerVolumes: { ...peerVolumes, [userId]: volume } });
    },

    togglePeerMute: (userId: string) => {
      const { mutedPeers, rtcManager: mgr, peerVolumes } = get();
      const next = new Set(mutedPeers);
      if (next.has(userId)) {
        // Unmute: restore saved volume
        next.delete(userId);
        const vol = peerVolumes[userId] ?? 1.0;
        mgr.setPeerVolume(userId, vol);
      } else {
        // Mute: set gain to 0
        next.add(userId);
        mgr.setPeerVolume(userId, 0);
      }
      set({ mutedPeers: next });
    },

    toggleCamera: async () => {
      const { rtcManager: mgr, isCameraOn, currentChannelId } = get();
      if (isCameraOn) {
        mgr.stopCamera();
        set({ isCameraOn: false, localVideoStream: null });
        if (currentChannelId) {
          emitVoice?.('voice:camera-toggle', { channelId: currentChannelId, isCameraOn: false });
        }
      } else {
        try {
          const stream = await mgr.startCamera('medium');
          set({ isCameraOn: true, localVideoStream: stream });
          if (!get().showMediaPanel) {
            const keys = new Set(get().activePanelKeys);
            keys.add('video');
            set({ showMediaPanel: true, activePanelKeys: keys });
          }
          if (currentChannelId) {
            emitVoice?.('voice:camera-toggle', { channelId: currentChannelId, isCameraOn: true });
          }
        } catch (err) {
          console.error('Failed to start camera:', err);
        }
      }
    },

    toggleScreenShare: async () => {
      const { rtcManager: mgr, isScreenSharing, currentChannelId } = get();
      const localUserId = useAuthStore.getState().user?.id;

      // Helper: update local participant's isScreenSharing in channels
      const updateLocalParticipant = (sharing: boolean) => {
        if (!currentChannelId || !localUserId) return;
        set((state) => ({
          channels: state.channels.map((ch) => {
            if (ch.id !== currentChannelId) return ch;
            return {
              ...ch,
              participants: ch.participants.map((p) =>
                p.userId === localUserId ? { ...p, isScreenSharing: sharing } : p,
              ),
            };
          }),
        }));
      };

      if (isScreenSharing) {
        mgr.stopScreenShare();
        set({ isScreenSharing: false, localVideoStream: mgr.getLocalVideoStream() });
        updateLocalParticipant(false);
        if (currentChannelId) {
          emitVoice?.('voice:screen-toggle', { channelId: currentChannelId, isScreenSharing: false });
        }
        // Auto-close annotation overlay when screen share stops
        const overlayApi = (window as any).electronAPI?.annotationOverlay;
        if (overlayApi) {
          overlayApi.close();
          set({ annotationOverlayActive: false });
        }
      } else {
        try {
          await mgr.startScreenShare();
          set({
            isScreenSharing: true,
            localVideoStream: mgr.getLocalVideoStream(),
            meetingTab: 'screen',
            showMeetingPanel: true,
          });
          updateLocalParticipant(true);
          if (!get().showMediaPanel) {
            const keys = new Set(get().activePanelKeys);
            keys.add('video');
            set({ showMediaPanel: true, activePanelKeys: keys });
          }
          if (currentChannelId) {
            emitVoice?.('voice:screen-toggle', { channelId: currentChannelId, isScreenSharing: true });
          }
          // Auto-open annotation overlay when screen share starts (Electron only)
          const overlayApi = (window as any).electronAPI?.annotationOverlay;
          if (overlayApi && currentChannelId) {
            overlayApi.open(currentChannelId);
            set({ annotationOverlayActive: true });
          }
        } catch (err: any) {
          console.error('Failed to start screen share:', err);
          const msg = err?.message || String(err);
          if (msg.includes('INSECURE_CONTEXT')) {
            alert('화면 공유는 HTTPS 또는 localhost 환경에서만 사용할 수 있습니다.\n외부 IP로 접속한 경우 HTTPS 설정이 필요합니다.');
          }
        }
      }
    },

    setInputDevice: (deviceId) => {
      const { rtcManager: mgr } = get();
      mgr.setInputDevice(deviceId);
      set({ inputDeviceId: deviceId });
    },

    setOutputDevice: (deviceId) => {
      const { rtcManager: mgr } = get();
      mgr.setOutputDevice(deviceId);
      set({ outputDeviceId: deviceId });
    },

    setNoiseGate: (enabled, threshold) => {
      const { rtcManager: mgr } = get();
      mgr.setNoiseGate(enabled, threshold);
      set({ noiseGateEnabled: enabled, noiseGateThreshold: threshold });
      localStorage.setItem('anonchat_voice_noisegate_enabled', String(enabled));
      localStorage.setItem('anonchat_voice_noisegate_threshold', String(threshold));
    },

    setEchoCancellation: (enabled) => {
      const { rtcManager: mgr } = get();
      mgr.setEchoCancellation(enabled);
      set({ echoCancellation: enabled });
      localStorage.setItem('anonchat_voice_echo_cancellation', String(enabled));
    },

    getInputLevel: () => {
      return get().rtcManager.getInputLevel();
    },

    // Socket event handlers
    onVoiceUserJoined: (channelId, participant) => {
      set((state) => {
        const channels = state.channels.map((ch) => {
          if (ch.id !== channelId) return ch;
          // Avoid duplicate
          if (ch.participants.some((p) => p.userId === participant.userId)) return ch;
          return { ...ch, participants: [...ch.participants, participant] };
        });
        return { channels };
      });

      // The new joiner will send offers to us via ack callback.
      // We don't create offers here - we just wait for incoming offers.
      // This prevents the self-offer bug (server now uses socket.to() excluding sender).

      // Play join sound and notify overlay if we're in this channel
      if (get().currentChannelId === channelId) {
        playJoinSound();

        // Send voice join toast to overlay
        const eAPI = (window as any).electronAPI;
        const channel = get().channels.find((ch) => ch.id === channelId);
        eAPI?.overlayShowToast?.({
          nickname: participant.nickname || participant.userId.slice(0, 6),
          content: '음성 채널 참가',
          roomTitle: channel?.name || '음성',
        });
      }
    },

    onVoiceUserLeft: (channelId, userId) => {
      // Capture participant info BEFORE removing from state
      const { currentChannelId, channels: prevChannels, rtcManager: mgr } = get();
      const prevChannel = prevChannels.find((ch) => ch.id === channelId);
      const leavingUser = prevChannel?.participants.find((p) => p.userId === userId);

      set((state) => {
        const channels = state.channels.map((ch) => {
          if (ch.id !== channelId) return ch;
          return {
            ...ch,
            participants: ch.participants.filter((p) => p.userId !== userId),
          };
        });
        return { channels };
      });

      // Remove WebRTC peer and notify overlay
      if (currentChannelId === channelId) {
        mgr.removePeer(userId);
        playLeaveSound();

        // Send voice leave toast to overlay
        const eAPI = (window as any).electronAPI;
        eAPI?.overlayShowToast?.({
          nickname: leavingUser?.nickname || userId.slice(0, 6),
          content: '음성 채널 퇴장',
          roomTitle: prevChannel?.name || '음성',
        });
      }
    },

    onVoiceStateUpdated: (channelId, userId, updates) => {
      set((state) => {
        const channels = state.channels.map((ch) => {
          if (ch.id !== channelId) return ch;
          return {
            ...ch,
            participants: ch.participants.map((p) =>
              p.userId === userId ? { ...p, ...updates } : p,
            ),
          };
        });
        return { channels };
      });
    },

    onVoiceChannelCreated: (channel) => {
      set((state) => {
        // Only add channels belonging to the current room
        if (state.currentRoomId && channel.roomId && channel.roomId !== state.currentRoomId) return state;
        // Duplicate guard (REST response + socket broadcast race)
        if (state.channels.some((ch) => ch.id === channel.id)) return state;
        return { channels: [...state.channels, channel] };
      });
    },

    onVoiceChannelDeleted: (channelId) => {
      const { currentChannelId } = get();
      if (currentChannelId === channelId) {
        get().leaveChannel();
      }
      set((state) => ({
        channels: state.channels.filter((ch) => ch.id !== channelId),
      }));
    },

    onVoiceSignal: async (fromUserId, channelId, type, data) => {
      const { currentChannelId, rtcManager: mgr } = get();
      if (currentChannelId !== channelId) return;

      switch (type) {
        case 'offer':
          await mgr.handleOffer(fromUserId, data as RTCSessionDescriptionInit);
          break;
        case 'answer':
          await mgr.handleAnswer(fromUserId, data as RTCSessionDescriptionInit);
          break;
        case 'ice-candidate':
          await mgr.handleIceCandidate(fromUserId, data as RTCIceCandidateInit);
          break;
      }
    },

    onVoiceCameraToggled: (channelId, userId, isCameraOn) => {
      if (get().currentChannelId !== channelId) return;
      set((state) => ({
        channels: state.channels.map((ch) => {
          if (ch.id !== channelId) return ch;
          return {
            ...ch,
            participants: ch.participants.map((p) =>
              p.userId === userId ? { ...p, isCameraOn } : p,
            ),
          };
        }),
      }));
    },

    onVoiceScreenToggled: (channelId, userId, isScreenSharing) => {
      console.log('[VoiceStore] onVoiceScreenToggled:', { channelId, userId, isScreenSharing, currentChannelId: get().currentChannelId });
      if (get().currentChannelId !== channelId) return;
      set((state) => ({
        channels: state.channels.map((ch) => {
          if (ch.id !== channelId) return ch;
          return {
            ...ch,
            participants: ch.participants.map((p) =>
              p.userId === userId ? { ...p, isScreenSharing } : p,
            ),
          };
        }),
      }));
      // Auto-select screen sharing user if none selected
      if (isScreenSharing && get().selectedScreenUserId === null) {
        set({ selectedScreenUserId: userId });
      }
      // Clear selection if user stopped sharing
      if (!isScreenSharing && get().selectedScreenUserId === userId) {
        set({ selectedScreenUserId: null });
      }
      // Auto-open meeting panel and switch to screen tab when remote user starts sharing
      if (isScreenSharing) {
        set({ meetingTab: 'screen', showMeetingPanel: true });
      }
    },

    setSpeaking: (userId, isSpeaking) => {
      set((state) => {
        const next = new Set(state.speakingUsers);
        if (isSpeaking) {
          next.add(userId);
        } else {
          next.delete(userId);
        }
        return { speakingUsers: next };
      });
      broadcastSpeakingState();
    },

    // Voice panel visibility (layout-level, persisted)
    showVoicePanel: true,
    setShowVoicePanel: (show: boolean) => set({ showVoicePanel: show }),
    toggleVoicePanel: () => set((s) => ({ showVoicePanel: !s.showVoicePanel })),

    // Media panel state
    showMediaPanel: false,
    activePanelKeys: new Set<PanelKey>(['video']),
    setShowMediaPanel: (show: boolean) => set({ showMediaPanel: show }),
    toggleMediaPanel: () => set((s) => ({ showMediaPanel: !s.showMediaPanel })),
    togglePanelKey: (key: PanelKey) => {
      const prev = get().activePanelKeys;
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) next.delete(key);
      } else {
        next.add(key);
      }
      set({ activePanelKeys: next });
    },

    // MeetingPanel state
    showMeetingPanel: false,
    meetingTab: 'screen' as MeetingTab,
    selectedScreenUserId: null,
    annotationMode: false,
    setShowMeetingPanel: (show: boolean) => {
      set({ showMeetingPanel: show });
      if (show) {
        // When opening panel, auto-select first screen sharer if none selected
        if (get().selectedScreenUserId === null) {
          const channel = get().channels.find((ch) => ch.id === get().currentChannelId);
          if (channel) {
            const firstSharer = channel.participants.find((p) => p.isScreenSharing);
            if (firstSharer) {
              set({ selectedScreenUserId: firstSharer.userId });
            }
          }
        }
      } else {
        // When closing panel, also stop screen share if active
        if (get().isScreenSharing) {
          get().toggleScreenShare();
        }
      }
    },
    setMeetingTab: (tab: MeetingTab) => set({ meetingTab: tab }),
    setSelectedScreenUserId: (userId: string | null) => set({ selectedScreenUserId: userId }),
    setAnnotationMode: (on: boolean) => set({ annotationMode: on }),

    // Voice chat overlay
    showVoiceChat: false,
    toggleVoiceChat: () => set((state) => ({ showVoiceChat: !state.showVoiceChat })),

    // Annotation overlay (Electron desktop overlay)
    annotationOverlayActive: false,
    setAnnotationOverlayActive: (active: boolean) => set({ annotationOverlayActive: active }),

    // Screen source picker (Electron only)
    showScreenPicker: false,
    setShowScreenPicker: (show: boolean) => set({ showScreenPicker: show }),

    // Voice chat messages
    voiceChatMessages: [],
    addVoiceChatMessage: (msg) => {
      set((state) => ({
        voiceChatMessages: [...state.voiceChatMessages.slice(-199), msg],
      }));
    },
    clearVoiceChatMessages: () => set({ voiceChatMessages: [] }),

    reset: () => {
      const { rtcManager: mgr } = get();
      mgr.destroy();
      set({
        channels: [],
        currentRoomId: null,
        currentChannelId: null,
        connectionState: 'disconnected',
        connectionError: null,
        isMuted: false,
        isDeafened: false,
        speakingUsers: EMPTY_SPEAKING,
      });
    },
  };
});
