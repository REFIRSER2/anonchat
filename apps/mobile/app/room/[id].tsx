import { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Send, ArrowLeft, Mic, Headphones, Volume2, Plus, Users, Trash2 } from 'lucide-react-native';
import {
  useChatStore,
  useRoomStore,
  useAuthStore,
  getSocket,
  SERVER_EVENTS,
  getVoiceChannels,
  type Message,
  type VoiceChannel,
} from '@anon-chat/shared';
import { colors, spacing, radius, typography, sizes } from '../../src/theme';

const EMPTY_MESSAGES: Message[] = [];

function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const hours = d.getHours().toString().padStart(2, '0');
  const minutes = d.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const roomId = id as string;
  const router = useRouter();
  const [input, setInput] = useState('');
  const flatListRef = useRef<FlatList>(null);

  const user = useAuthStore((s) => s.user);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const messagesByRoom = useChatStore((s) => s.messagesByRoom);
  const messages = messagesByRoom[roomId] ?? EMPTY_MESSAGES;
  const isLoading = useChatStore((s) => s.isLoading);

  // Voice state
  const [voiceChannels, setVoiceChannels] = useState<VoiceChannel[]>([]);
  const [isVoiceLoading, setIsVoiceLoading] = useState(false);
  const [showVoicePanel, setShowVoicePanel] = useState(true);

  // --- Mount: fetch room, messages, voice channels, join socket room, attach listeners ---
  useEffect(() => {
    useRoomStore.getState().fetchRoom(roomId);
    useChatStore.getState().fetchMessages(roomId);
    useChatStore.getState().joinSocketRoom(roomId);
    
    fetchVoiceChannels();

    const socket = getSocket();

    const handleNewMessage = (msg: Message) => {
      useChatStore.getState().onNewMessage(msg);
    };

    const handleTypingUpdate = (data: {
      roomId: string;
      userId: string;
      nickname: string;
      isTyping: boolean;
    }) => {
      useChatStore
        .getState()
        .onTypingUpdate(data.roomId, data.userId, data.nickname, data.isTyping);
    };

    const handleMessageDeleted = (data: {
      messageId: string;
      roomId: string;
    }) => {
      useChatStore.getState().onMessageDeleted(data.messageId, data.roomId);
    };

    const handleReadUpdate = (data: {
      messageId: string;
      readCount: number;
    }) => {
      useChatStore.getState().onReadUpdate(data.messageId, data.readCount);
    };

    socket.on(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage);
    socket.on(SERVER_EVENTS.CHAT_TYPING_UPDATE, handleTypingUpdate);
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_DELETED, handleMessageDeleted);
    socket.on(SERVER_EVENTS.CHAT_READ_UPDATE, handleReadUpdate);

    return () => {
      useChatStore.getState().leaveSocketRoom(roomId);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage);
      socket.off(SERVER_EVENTS.CHAT_TYPING_UPDATE, handleTypingUpdate);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_DELETED, handleMessageDeleted);
      socket.off(SERVER_EVENTS.CHAT_READ_UPDATE, handleReadUpdate);
    };
  }, [roomId]);

  const fetchVoiceChannels = async () => {
    try {
      setIsVoiceLoading(true);
      const res = await getVoiceChannels(roomId);
      if (res.success) {
        setVoiceChannels(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch voice channels:', err);
    } finally {
      setIsVoiceLoading(false);
    }
  };

  // --- Auto-scroll when new messages arrive ---
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages.length]);

  // --- Send message ---
  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text) return;
    useChatStore.getState().sendMessage(roomId, 'text', text);
    setInput('');
  }, [input, roomId]);

  // --- Render a single message ---
  const renderMessage = useCallback(
    ({ item }: { item: Message }) => {
      // System messages
      if (item.type === 'system') {
        return (
          <View style={styles.systemMsgRow}>
            <Text style={styles.systemMsgText}>{item.content}</Text>
          </View>
        );
      }

      const isMine = item.userId === user?.id;
      const isDeleted = item.deletedAt !== null;

      const handleProfilePress = () => {
        const profileQuery = item.senderProfileType === 'anonymous' ? '&profileType=anonymous' : '';
        router.push(`/user-profile?userId=${item.userId}${profileQuery}` as any);
      };

      return (
        <View style={[styles.msgRow, isMine && styles.msgRowMine]}>
          {/* Avatar for other users */}
          {!isMine && (
            <TouchableOpacity onPress={handleProfilePress} activeOpacity={0.7}>
              <View style={styles.msgAvatar}>
                <Text style={styles.msgAvatarText}>
                  {item.senderNickname?.[0] ?? '?'}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          <View
            style={isMine ? styles.myMsgContainer : styles.otherMsgContainer}
          >
            {/* Sender nickname for others */}
            {!isMine && (
              <TouchableOpacity onPress={handleProfilePress} activeOpacity={0.7}>
                <Text style={styles.senderName}>{item.senderNickname}</Text>
              </TouchableOpacity>
            )}

            <View style={styles.bubbleRow}>
              {/* Meta on left side for own messages */}
              {isMine && (
                <View style={styles.metaLeft}>
                  {item.readCount > 0 && (
                    <Text style={styles.readCount}>{item.readCount}</Text>
                  )}
                  <Text style={styles.time}>
                    {formatTime(item.createdAt)}
                  </Text>
                </View>
              )}

              {/* Bubble */}
              <View
                style={[
                  styles.bubble,
                  isMine ? styles.myBubble : styles.otherBubble,
                ]}
              >
                {isDeleted ? (
                  <Text style={styles.deletedText}>
                    삭제된 메시지입니다
                  </Text>
                ) : (
                  <Text
                    style={
                      isMine ? styles.myBubbleText : styles.otherBubbleText
                    }
                  >
                    {item.content}
                  </Text>
                )}
              </View>

              {/* Meta on right side for other messages */}
              {!isMine && (
                <View style={styles.metaRight}>
                  {item.readCount > 0 && (
                    <Text style={styles.readCount}>{item.readCount}</Text>
                  )}
                  <Text style={styles.time}>
                    {formatTime(item.createdAt)}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      );
    },
    [user?.id],
  );

  const keyExtractor = useCallback((item: Message) => item.id, []);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text.primary} />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.roomTitle} numberOfLines={1}>
            {currentRoom?.title ?? ''}
          </Text>
          <Text style={styles.memberInfo}>
            {currentRoom ? `${currentRoom.memberCount}명 참여중` : ''}
          </Text>
        </View>
        <TouchableOpacity 
          style={styles.voiceToggleBtn} 
          onPress={() => setShowVoicePanel(!showVoicePanel)}
        >
          <Mic size={20} color={showVoicePanel ? colors.accent : colors.text.secondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.mainLayout}>
        {/* Chat area */}
        <KeyboardAvoidingView
          style={styles.chatArea}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}
        >
          {isLoading && messages.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.text.tertiary} />
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={keyExtractor}
              renderItem={renderMessage}
              contentContainerStyle={styles.messageList}
              onContentSizeChange={() =>
                flatListRef.current?.scrollToEnd({ animated: false })
              }
            />
          )}

          {/* Input bar */}
          <View style={styles.inputBar}>
            <TextInput
              style={styles.textInput}
              value={input}
              onChangeText={setInput}
              placeholder="메시지를 입력하세요..."
              placeholderTextColor={colors.text.tertiary}
              multiline
              returnKeyType="send"
              onSubmitEditing={handleSend}
              blurOnSubmit
            />
            <TouchableOpacity
              style={[styles.sendBtn, !input.trim() && styles.sendBtnDisabled]}
              onPress={handleSend}
              disabled={!input.trim()}
            >
              <Send size={18} color={colors.text.inverse} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        {/* Voice Panel (Right Side) */}
        {showVoicePanel && (
          <View style={styles.voicePanel}>
            <View style={styles.voicePanelHeader}>
              <Text style={styles.voicePanelTitle}>음성 채팅 목록</Text>
              <TouchableOpacity onPress={fetchVoiceChannels}>
                <Plus size={18} color={colors.text.secondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.voiceList}>
              {isVoiceLoading && voiceChannels.length === 0 ? (
                <ActivityIndicator size="small" color={colors.text.tertiary} style={{ marginTop: 20 }} />
              ) : (
                <>
                  {voiceChannels.length === 0 ? (
                    <Text style={styles.emptyVoiceText}>개설된 음성 채널이 없습니다.</Text>
                  ) : (
                    voiceChannels.map((channel) => (
                      <View key={channel.id} style={styles.voiceChannelItem}>
                        <View style={styles.voiceChannelInfo}>
                          <Volume2 size={16} color={colors.accent} />
                          <Text style={styles.voiceChannelName} numberOfLines={1}>
                            {channel.name}
                          </Text>
                          <View style={styles.participantBadge}>
                            <Users size={12} color={colors.text.tertiary} />
                            <Text style={styles.participantCount}>
                              {channel.participants.length}/{channel.maxParticipants}
                            </Text>
                          </View>
                        </View>
                        
                        {channel.participants.length > 0 && (
                          <View style={styles.participantList}>
                            {channel.participants.map((p) => (
                              <View key={p.id} style={styles.participantItem}>
                                <View style={styles.participantAvatar}>
                                  <Text style={styles.participantAvatarText}>
                                    {p.nickname[0]}
                                  </Text>
                                  {p.isSpeaking && <View style={styles.speakingIndicator} />}
                                </View>
                                <Text style={styles.participantName} numberOfLines={1}>
                                  {p.nickname}
                                </Text>
                                <View style={styles.participantIcons}>
                                  {p.isMuted && <Mic size={12} color={colors.error} />}
                                  {p.isDeafened && <Headphones size={12} color={colors.error} />}
                                </View>
                              </View>
                            ))}
                          </View>
                        )}
                        
                        <TouchableOpacity style={styles.joinVoiceBtn}>
                          <Text style={styles.joinVoiceBtnText}>입장</Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  )}
                </>
              )}
            </ScrollView>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  mainLayout: {
    flex: 1,
    flexDirection: 'row',
  },

  // --- Header ---
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.primary,
  },
  backBtn: {
    padding: spacing.sm,
  },
  headerInfo: {
    flex: 1,
    marginLeft: spacing.xs,
  },
  roomTitle: {
    fontSize: typography.body.fontSize,
    fontWeight: '600',
    color: colors.text.primary,
  },
  memberInfo: {
    fontSize: typography.small.fontSize,
    color: colors.text.secondary,
    marginTop: 1,
  },
  voiceToggleBtn: {
    padding: spacing.sm,
  },

  // --- Chat area ---
  chatArea: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageList: {
    padding: spacing.md,
    gap: spacing.sm,
  },

  // --- System messages ---
  systemMsgRow: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  systemMsgText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
    textAlign: 'center',
  },

  // --- Message rows ---
  msgRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  msgRowMine: {
    justifyContent: 'flex-end',
  },

  // --- Avatar ---
  msgAvatar: {
    width: sizes.avatarSm,
    height: sizes.avatarSm,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  msgAvatarText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.secondary,
  },

  // --- Message containers ---
  myMsgContainer: {
    alignItems: 'flex-end',
    maxWidth: '75%',
  },
  otherMsgContainer: {
    maxWidth: '75%',
  },
  senderName: {
    fontSize: typography.small.fontSize,
    color: colors.text.secondary,
    fontWeight: '500',
    marginBottom: 2,
  },

  // --- Bubble row ---
  bubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  metaLeft: {
    alignItems: 'flex-end',
    marginRight: 2,
  },
  metaRight: {
    alignItems: 'flex-start',
    marginLeft: 2,
  },
  readCount: {
    fontSize: 10,
    color: colors.text.tertiary,
  },
  time: {
    fontSize: 10,
    color: colors.text.tertiary,
  },

  // --- Bubbles ---
  bubble: {
    borderRadius: radius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '100%',
  },
  myBubble: {
    backgroundColor: colors.bubble.mine,
    borderTopRightRadius: radius.sm,
  },
  otherBubble: {
    backgroundColor: colors.bubble.other,
    borderTopLeftRadius: radius.sm,
  },
  myBubbleText: {
    fontSize: typography.body.fontSize,
    color: colors.bubble.mineText,
    lineHeight: typography.body.lineHeight,
  },
  otherBubbleText: {
    fontSize: typography.body.fontSize,
    color: colors.bubble.otherText,
    lineHeight: typography.body.lineHeight,
  },
  deletedText: {
    fontSize: typography.body.fontSize,
    color: colors.text.tertiary,
    fontStyle: 'italic',
    lineHeight: typography.body.lineHeight,
  },

  // --- Input bar ---
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 0.5,
    borderTopColor: colors.border.primary,
    backgroundColor: colors.background.primary,
    gap: spacing.sm,
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    fontSize: typography.body.fontSize,
    color: colors.text.primary,
    maxHeight: 100,
  },
  sendBtn: {
    width: sizes.buttonSm,
    height: sizes.buttonSm,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.3,
  },

  // --- Voice Panel ---
  voicePanel: {
    width: 200,
    backgroundColor: colors.background.secondary,
    borderLeftWidth: 0.5,
    borderLeftColor: colors.border.primary,
  },
  voicePanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.primary,
  },
  voicePanelTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary,
  },
  voiceList: {
    padding: spacing.sm,
    gap: spacing.sm,
  },
  emptyVoiceText: {
    fontSize: 12,
    color: colors.text.tertiary,
    textAlign: 'center',
    marginTop: 20,
  },
  voiceChannelItem: {
    backgroundColor: colors.background.tertiary,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  voiceChannelInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  voiceChannelName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
  participantBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.background.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  participantCount: {
    fontSize: 10,
    color: colors.text.secondary,
  },
  participantList: {
    paddingLeft: spacing.sm,
    gap: 4,
    marginTop: 4,
  },
  participantItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  participantAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.background.primary,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  participantAvatarText: {
    fontSize: 10,
    color: colors.text.secondary,
  },
  speakingIndicator: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2ECC71',
    borderWidth: 1,
    borderColor: colors.background.tertiary,
  },
  participantName: {
    flex: 1,
    fontSize: 12,
    color: colors.text.secondary,
  },
  participantIcons: {
    flexDirection: 'row',
    gap: 2,
  },
  joinVoiceBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingVertical: 4,
    alignItems: 'center',
    marginTop: 4,
  },
  joinVoiceBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text.inverse,
  },
});
