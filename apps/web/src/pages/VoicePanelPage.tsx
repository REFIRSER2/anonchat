import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  useAuthStore,
  getMembers,
  getSocket,
  connectSocket,
} from '@anon-chat/shared';
import type { RoomMember } from '@anon-chat/shared';
import { VoiceChannelList, useVoiceStore, setVoiceEmitter } from '../voice';

/**
 * Standalone voice panel page for Electron child window.
 * Opens as a separate BrowserWindow that magnetically snaps to the main chat window.
 * Voice controls are in a separate VoiceControlPage window (BroadcastChannel sync).
 * Route: /voice-panel/:roomId
 */
export default function VoicePanelPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const user = useAuthStore((s) => s.user);
  const [currentRoomId, setCurrentRoomId] = useState(roomId || '');
  const [nickname, setNickname] = useState('사용자');
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  // Listen for room changes from main window (Electron IPC)
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.onVoicePanelRoomChange) return;
    eApi.onVoicePanelRoomChange((newRoomId: string) => {
      setCurrentRoomId(newRoomId);
    });
  }, []);

  // Fetch membership info when room changes
  useEffect(() => {
    if (!currentRoomId || !user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMembers(currentRoomId)
      .then((result) => {
        const me = result.data.find((m: RoomMember) => m.userId === user.id);
        if (me) {
          setNickname(me.nickname || user.nickname || '사용자');
          setIsAdmin(me.role === 'owner' || me.role === 'admin');
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [currentRoomId, user?.id, user?.nickname]);

  // Setup Socket.IO voice event listeners
  useEffect(() => {
    if (!currentRoomId) return;

    // Ensure socket is connected
    connectSocket();
    const socket = getSocket();
    const voiceStore = useVoiceStore.getState();

    // Set emitter for voice store
    setVoiceEmitter((event, data, callback?) => {
      if (socket.connected) {
        socket.emit(event, data, callback);
        return;
      }
      console.warn('[VoicePanelPage] Socket not connected, waiting...');
      const timeout = setTimeout(() => {
        socket.off('connect', onConnect);
        console.error('[VoicePanelPage] Socket connection timeout (3s)');
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Socket not connected' });
        }
      }, 3000);
      const onConnect = () => {
        clearTimeout(timeout);
        socket.emit(event, data, callback);
      };
      socket.once('connect', onConnect);
    });

    const handleVoiceUserJoined = (payload: any) => {
      voiceStore.onVoiceUserJoined(payload.channelId, payload.participant);
    };
    const handleVoiceUserLeft = (payload: any) => {
      voiceStore.onVoiceUserLeft(payload.channelId, payload.userId);
    };
    const handleVoiceStateUpdated = (payload: any) => {
      voiceStore.onVoiceStateUpdated(payload.channelId, payload.userId, {
        isMuted: payload.isMuted,
        isDeafened: payload.isDeafened,
      });
    };
    const handleVoiceSignal = (payload: any) => {
      voiceStore.onVoiceSignal(payload.fromUserId, payload.channelId, payload.type, payload.data);
    };
    const handleVoiceChannelCreated = (payload: any) => {
      voiceStore.onVoiceChannelCreated(payload);
    };
    const handleVoiceChannelDeleted = (payload: any) => {
      voiceStore.onVoiceChannelDeleted(payload.channelId);
    };
    const handleVoiceCameraToggled = (payload: any) => {
      voiceStore.onVoiceCameraToggled(payload.channelId, payload.userId, payload.isCameraOn);
    };
    const handleVoiceScreenToggled = (payload: any) => {
      voiceStore.onVoiceScreenToggled(payload.channelId, payload.userId, payload.isScreenSharing);
    };
    const handleVoiceChatMessage = (data: { channelId: string; message: any }) => {
      useVoiceStore.getState().addVoiceChatMessage(data.message);
    };

    socket.on('voice:user-joined', handleVoiceUserJoined);
    socket.on('voice:user-left', handleVoiceUserLeft);
    socket.on('voice:state-updated', handleVoiceStateUpdated);
    socket.on('voice:signal', handleVoiceSignal);
    socket.on('voice:channel-created', handleVoiceChannelCreated);
    socket.on('voice:channel-deleted', handleVoiceChannelDeleted);
    socket.on('voice:camera-toggled', handleVoiceCameraToggled);
    socket.on('voice:screen-toggled', handleVoiceScreenToggled);
    socket.on('voice:chat-message', handleVoiceChatMessage);

    return () => {
      socket.off('voice:user-joined', handleVoiceUserJoined);
      socket.off('voice:user-left', handleVoiceUserLeft);
      socket.off('voice:state-updated', handleVoiceStateUpdated);
      socket.off('voice:signal', handleVoiceSignal);
      socket.off('voice:channel-created', handleVoiceChannelCreated);
      socket.off('voice:channel-deleted', handleVoiceChannelDeleted);
      socket.off('voice:camera-toggled', handleVoiceCameraToggled);
      socket.off('voice:screen-toggled', handleVoiceScreenToggled);
      socket.off('voice:chat-message', handleVoiceChatMessage);
      // Leave voice channel before clearing emitter
      const { currentChannelId } = useVoiceStore.getState();
      if (currentChannelId) {
        useVoiceStore.getState().leaveChannel();
      }
      setVoiceEmitter(null);
    };
  }, [currentRoomId]);

  // BroadcastChannel: publish voice state to VoiceControlPage, receive actions back
  useEffect(() => {
    const bc = new BroadcastChannel('voice-control-sync');

    // Publish current state immediately and on every change
    const publishState = () => {
      const s = useVoiceStore.getState();
      bc.postMessage({
        type: 'state',
        payload: {
          currentChannelId: s.currentChannelId,
          connectionState: s.connectionState,
          isMuted: s.isMuted,
          isDeafened: s.isDeafened,
          isCameraOn: s.isCameraOn,
          isScreenSharing: s.isScreenSharing,
        },
      });
    };

    const unsub = useVoiceStore.subscribe(publishState);
    // Publish initial state
    publishState();

    // Receive actions from VoiceControlPage
    bc.onmessage = (e) => {
      if (e.data?.type === 'action') {
        const store = useVoiceStore.getState();
        switch (e.data.action) {
          case 'toggleMute':
            store.toggleMute();
            break;
          case 'toggleDeafen':
            store.toggleDeafen();
            break;
          case 'toggleCamera':
            store.toggleCamera();
            break;
          case 'toggleScreenShare':
            store.toggleScreenShare();
            store.setMeetingTab('screen');
            store.setShowMeetingPanel(true);
            break;
          case 'openWhiteboard':
            store.setMeetingTab('whiteboard');
            store.setShowMeetingPanel(true);
            break;
          case 'openDocument':
            store.setMeetingTab('document');
            store.setShowMeetingPanel(true);
            break;
          case 'openVideoWindow': {
            const channelId = store.currentChannelId;
            if (channelId) {
              const url = `/voice/${currentRoomId}/${channelId}`;
              const eApi = (window as any).electronAPI;
              if (eApi?.openWindow) {
                eApi.openWindow(url);
              } else {
                window.open(url, 'voice-meeting', 'width=1024,height=768,toolbar=no,menubar=no');
              }
            }
            break;
          }
          case 'leaveChannel':
            store.leaveChannel();
            break;
        }
      }
    };

    return () => {
      unsub();
      bc.close();
    };
  }, [currentRoomId]);

  // Content size fitter: observe content height and resize Electron window accordingly
  const contentRef = useRef<HTMLDivElement>(null);
  const lastReportedHeight = useRef(0);
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.voicePanelResize || !contentRef.current) return;

    const DRAG_HANDLE_H = 20; // h-5 = 20px drag handle above contentRef

    const reportHeight = () => {
      if (!contentRef.current) return;
      // Use scrollHeight for full content measurement including expanded participants
      const h = contentRef.current.scrollHeight + DRAG_HANDLE_H;
      if (h > 0 && Math.abs(h - lastReportedHeight.current) > 1) {
        lastReportedHeight.current = h;
        console.log('[VoicePanel] ResizeObserver:', h);
        eApi.voicePanelResize(h);
      }
    };

    // ResizeObserver for size changes (channel add/remove, expand/collapse)
    const resizeObserver = new ResizeObserver(() => reportHeight());
    resizeObserver.observe(contentRef.current);

    // MutationObserver as backup for DOM changes that might not trigger ResizeObserver
    const mutationObserver = new MutationObserver(() => {
      // Delay to allow CSS transitions to settle
      requestAnimationFrame(reportHeight);
    });
    mutationObserver.observe(contentRef.current, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

    // Listen for transitionend to catch CSS max-h transitions (participant expand/collapse)
    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === 'max-height' || e.propertyName === 'height') {
        reportHeight();
      }
    };
    contentRef.current.addEventListener('transitionend', onTransitionEnd);
    const el = contentRef.current;

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      el.removeEventListener('transitionend', onTransitionEnd);
    };
  }, [currentRoomId]);

  // Screen share relay: relay screen share stream to separate window via local WebRTC
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.openScreenShareWindow) return;

    let bc: BroadcastChannel | null = null;
    let pc: RTCPeerConnection | null = null;
    let screenShareWindowOpen = false;
    let currentRelayStream: MediaStream | null = null;

    const cleanupRelay = () => {
      if (bc) {
        try { bc.postMessage({ type: 'stream-ended' }); } catch (_) {}
        bc.close();
        bc = null;
      }
      if (pc) {
        pc.close();
        pc = null;
      }
      currentRelayStream = null;
    };

    const setupRelay = async (stream: MediaStream) => {
      if (currentRelayStream === stream && pc) return; // same stream, already relaying
      cleanupRelay();
      currentRelayStream = stream;

      bc = new BroadcastChannel('screen-share-relay');
      const createOfferAndSend = async () => {
        pc = new RTCPeerConnection();
        stream.getTracks().forEach((track) => pc!.addTrack(track, stream));
        pc.onicecandidate = (e) => {
          if (e.candidate) bc?.postMessage({ type: 'ice-panel', candidate: e.candidate });
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        bc?.postMessage({ type: 'offer', sdp: pc.localDescription });
      };

      bc.onmessage = async (e) => {
        const d = e.data;
        if (d.type === 'viewer-ready') {
          await createOfferAndSend();
        } else if (d.type === 'answer' && pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
        } else if (d.type === 'ice-viewer' && pc) {
          await pc.addIceCandidate(new RTCIceCandidate(d.candidate));
        }
      };
    };

    const unsubscribe = useVoiceStore.subscribe((state) => {
      const channelId = state.currentChannelId;
      if (!channelId) {
        if (screenShareWindowOpen) {
          eApi.closeScreenShareWindow();
          screenShareWindowOpen = false;
          cleanupRelay();
        }
        return;
      }

      // Check if anyone is sharing (me or a remote participant)
      const channel = state.channels.find((c: { id: string }) => c.id === channelId);
      const myUserId = useAuthStore.getState().user?.id;
      const remoteSharingParticipant = channel?.participants.find(
        (p: { isScreenSharing?: boolean; userId: string }) => p.isScreenSharing && p.userId !== myUserId,
      );

      let activeStream: MediaStream | null = null;
      if (state.isScreenSharing && state.localVideoStream) {
        activeStream = state.localVideoStream;
      } else if (remoteSharingParticipant) {
        activeStream = state.remoteVideoStreams[remoteSharingParticipant.userId] || null;
      }

      if (activeStream) {
        if (!screenShareWindowOpen) {
          eApi.openScreenShareWindow();
          screenShareWindowOpen = true;
        }
        setupRelay(activeStream);
      } else {
        if (screenShareWindowOpen) {
          eApi.closeScreenShareWindow();
          screenShareWindowOpen = false;
          cleanupRelay();
        }
      }
    });

    return () => {
      unsubscribe();
      cleanupRelay();
      if (screenShareWindowOpen) {
        eApi.closeScreenShareWindow?.();
      }
    };
  }, [currentRoomId]);

  // Leave voice channel on window close
  useEffect(() => {
    const handleBeforeUnload = () => {
      const { currentChannelId } = useVoiceStore.getState();
      if (currentChannelId) {
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('voice:leave', { channelId: currentChannelId });
        }
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  if (!currentRoomId) {
    return (
      <div className="h-screen bg-dark-bg flex items-center justify-center text-dark-text-tertiary text-sm">
        채팅방을 선택해주세요
      </div>
    );
  }

  if (loading) {
    return (
      <div className="h-screen bg-dark-bg flex items-center justify-center text-dark-text-tertiary text-sm">
        로딩 중...
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden select-none" style={{ backgroundColor: '#1e1f22', minWidth: '332px' }}>
      {/* Drag handle for detaching from anchor (20px tall for easy grabbing) */}
      <div
        className="h-5 w-full cursor-move flex-shrink-0 flex items-center justify-center"
        style={{ WebkitAppRegion: 'drag', backgroundColor: '#1e1f22' } as React.CSSProperties}
      >
        {/* Grip indicator dots */}
        <div className="flex gap-1 opacity-30">
          <div className="w-1 h-1 rounded-full bg-gray-400" />
          <div className="w-1 h-1 rounded-full bg-gray-400" />
          <div className="w-1 h-1 rounded-full bg-gray-400" />
        </div>
      </div>
      <div ref={contentRef}>
        <VoiceChannelList
          roomId={currentRoomId}
          nickname={nickname}
          isAdmin={isAdmin}
          panelMode
        />
      </div>
    </div>
  );
}
