import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserPlus,
  UserMinus,
  Search,
  MessageCircle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  X,
  Plus,
  Trash2,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  ExternalLink,
  Ban,
} from 'lucide-react';
import {
  useFriendStore,
  useAuthStore,
  searchUsers,
  createDMRoom,
  getFriendCategories,
  createFriendCategoryApi,
  updateFriendCategoryApi,
  deleteFriendCategoryApi,
  assignFriendToCategory,
  removeFriendFromCategory,
} from '@anon-chat/shared';
import CountryFlag from '../components/CountryFlag';
import type { Friendship, FriendUser, SearchedUser, FriendCategory, User as UserType } from '@anon-chat/shared';
import { useTranslation } from 'react-i18next';

type TabType = 'all' | 'requests';

/** Consider a user "online" if lastActiveAt is within the last 5 minutes */
function isOnline(lastActiveAt: Date | string | null | undefined): boolean {
  if (!lastActiveAt) return false;
  const ts = typeof lastActiveAt === 'string' ? new Date(lastActiveAt).getTime() : lastActiveAt.getTime();
  return Date.now() - ts < 5 * 60 * 1000;
}

export default function FriendsPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchedUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [dmCreating, setDmCreating] = useState<string | null>(null);

  // Category state
  const [categories, setCategories] = useState<FriendCategory[]>([]);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  const handleDirectDM = async (friend: { id: string; nickname: string }) => {
    if (dmCreating) return;
    setDmCreating(friend.id);
    try {
      const result = await createDMRoom(friend.id);
      if (!!(window as any).electronAPI?.isElectron) {
        (window as any).electronAPI.openWindow(`/room/${result.data.id}?child=1`, {
          width: 480, height: 640, title: `DM - ${friend.nickname}`,
        });
      } else {
        navigate(`/room/${result.data.id}`);
      }
    } catch {
      alert(t('friends.dmCreateFailed'));
    } finally {
      setDmCreating(null);
    }
  };

  const friends = useFriendStore((s) => s.friends);
  const pendingRequests = useFriendStore((s) => s.pendingRequests);
  const sentRequests = useFriendStore((s) => s.sentRequests);
  const isLoading = useFriendStore((s) => s.isLoading);
  const fetchFriends = useFriendStore((s) => s.fetchFriends);
  const fetchPendingRequests = useFriendStore((s) => s.fetchPendingRequests);
  const fetchSentRequests = useFriendStore((s) => s.fetchSentRequests);
  const sendRequest = useFriendStore((s) => s.sendRequest);
  const acceptRequest = useFriendStore((s) => s.acceptRequest);
  const declineRequest = useFriendStore((s) => s.declineRequest);
  const removeFriend = useFriendStore((s) => s.removeFriend);

  // Fetch categories
  const fetchCategories = useCallback(async () => {
    try {
      const result = await getFriendCategories();
      setCategories(result.data);
    } catch {
      // silent
    }
  }, []);

  // Fetch data on mount
  useEffect(() => {
    fetchFriends();
    fetchPendingRequests();
    fetchSentRequests();
    fetchCategories();
  }, [fetchFriends, fetchPendingRequests, fetchSentRequests, fetchCategories]);

  // Debounced user search
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    setIsSearching(true);
    setShowSearchResults(true);
    const timer = setTimeout(async () => {
      try {
        const result = await searchUsers(searchQuery.trim());
        // Filter out current user from results
        const filtered = result.data.filter((u: SearchedUser) => u.id !== currentUser?.id);
        setSearchResults(filtered);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      setIsSearching(false);
    };
  }, [searchQuery, currentUser?.id]);

  const handleSendRequest = async (userId: string, profileType?: 'main' | 'anonymous') => {
    try {
      await sendRequest(userId, profileType);
      setSearchResults((prev) => prev.filter((u) => u.id !== userId));
      setShowSearchResults(false);
      setSearchQuery('');
      fetchSentRequests();
    } catch {
      // silent
    }
  };

  const handleAccept = async (friendshipId: string) => {
    try {
      await acceptRequest(friendshipId);
      fetchFriends();
      fetchPendingRequests();
    } catch {
      // silent
    }
  };

  const handleDecline = async (friendshipId: string) => {
    try {
      await declineRequest(friendshipId);
      fetchPendingRequests();
    } catch {
      // silent
    }
  };

  const handleRemove = async (friendId: string) => {
    if (!confirm(t('friends.removeFriend'))) return;
    try {
      await removeFriend(friendId);
      fetchFriends();
      fetchCategories();
    } catch {
      // silent
    }
  };

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) return;
    try {
      await createFriendCategoryApi(newCategoryName.trim());
      setNewCategoryName('');
      setShowCreateCategory(false);
      fetchCategories();
    } catch {
      // silent
    }
  };

  const handleToggleCollapse = async (categoryId: string, currentState: boolean) => {
    try {
      await updateFriendCategoryApi(categoryId, { isCollapsed: !currentState });
      setCategories((prev) =>
        prev.map((c) => (c.id === categoryId ? { ...c, isCollapsed: !currentState } : c))
      );
    } catch {
      // silent
    }
  };

  const requestsCount = pendingRequests.length + sentRequests.length;
  const tabs: { key: TabType; label: string; count?: number }[] = [
    { key: 'all', label: t('friends.all'), count: friends.length },
    { key: 'requests', label: '친구 요청', count: requestsCount },
  ];

  const friendSearchRef = useRef<HTMLInputElement>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  // Click-outside handler for search results dropdown
  useEffect(() => {
    if (!showSearchResults) return;
    const handler = (e: MouseEvent) => {
      if (
        searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node) &&
        friendSearchRef.current && !friendSearchRef.current.contains(e.target as Node)
      ) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showSearchResults]);

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Header */}
      <div className="px-5 pt-6 pb-4 bg-dark-bg border-b border-dark-border">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-bold text-dark-text">{t('friends.title', '친구')}</h1>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                friendSearchRef.current?.focus();
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-semibold hover:bg-dark-bg-secondary transition-colors"
            >
              <UserPlus size={16} /> {t('friends.addFriend')}
            </button>
            {activeTab === 'all' && (
              <button
                onClick={() => setShowCreateCategory(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-semibold hover:bg-dark-bg-secondary transition-colors"
              >
                <FolderPlus size={16} /> {t('friends.category')}
              </button>
            )}
          </div>
        </div>

        {/* Search - always visible */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
          <input
            ref={friendSearchRef}
            type="text"
            placeholder={t('friends.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => {
              if (searchResults.length > 0) setShowSearchResults(true);
            }}
            className="w-full pl-9 pr-8 py-2 bg-dark-bg-secondary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
                setShowSearchResults(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-text-tertiary hover:text-dark-text"
            >
              <X size={14} />
            </button>
          )}

          {/* Search results dropdown */}
          {showSearchResults && (
            <div ref={searchDropdownRef} className="absolute left-0 right-0 top-full bg-dark-bg-elevated border border-dark-border shadow-lg z-50 max-h-60 overflow-y-auto anim-slide-down">
              {isSearching ? (
                <div className="flex items-center justify-center py-6">
                  <div className="animate-spin w-5 h-5 border-2 border-dark-text border-t-transparent rounded-full" />
                </div>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-dark-text-tertiary text-center py-6">
                  {t('common.noResults')}
                </p>
              ) : (
                searchResults.map((user) => {
                  const alreadyFriend = friends.some((f) => {
                    const fu = f.requesterId === currentUser?.id ? f.addressee : f.requester;
                    return fu?.id === user.id;
                  });
                  const alreadySent = sentRequests.some((r) => r.addresseeId === user.id);
                  return (
                    <div
                      key={user.id}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-dark-bg-tertiary transition-colors border-b border-dark-border/20"
                    >
                      <div className="w-9 h-9 bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {user.avatarUrl ? (
                          <img src={user.avatarUrl} alt={user.nickname} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-sm font-bold text-dark-text-secondary">{user.nickname[0]}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium truncate">{user.nickname}</p>
                          <span className="text-[10px] text-dark-text-tertiary flex-shrink-0 font-mono">{user.uniqueTag}</span>
                        </div>
                        {user.statusText && (
                          <p className="text-xs text-dark-text-secondary truncate mt-0.5">{user.statusText}</p>
                        )}
                      </div>
                      {alreadyFriend ? (
                        <span className="px-3 py-1.5 text-xs text-dark-text-tertiary">{t('friends.alreadyFriend')}</span>
                      ) : alreadySent ? (
                        <span className="px-3 py-1.5 text-xs text-dark-text-tertiary">{t('friends.requested')}</span>
                      ) : (
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            onClick={() => handleSendRequest(user.id)}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-dark-text text-dark-bg text-xs font-medium hover:bg-dark-text/80 transition-colors"
                            title="메인 프로필로 친구 추가"
                          >
                            <UserPlus size={12} />
                            메인
                          </button>
                          <button
                            onClick={() => handleSendRequest(user.id, 'anonymous')}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-purple-600 text-white text-xs font-medium hover:bg-purple-500 transition-colors"
                            title="익명 프로필로 친구 추가"
                          >
                            <UserPlus size={12} />
                            익명
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Tabs styled as toggle buttons */}
        <div className="flex gap-2 mt-2">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-dark-text text-dark-bg'
                  : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
              }`}
            >
              {tab.label}{tab.count !== undefined && tab.count > 0 ? ` (${tab.count})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {isLoading && friends.length === 0 && pendingRequests.length === 0 && sentRequests.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin w-6 h-6 border-2 border-dark-text border-t-transparent rounded-full" />
          </div>
        ) : (
          <>
            {activeTab === 'all' && (
              <CategorizedFriendsTab
                friendships={friends}
                currentUserId={currentUser?.id || ''}
                categories={categories}
                onRemove={handleRemove}
                onDM={(friend) => handleDirectDM(friend)}
                onToggleCollapse={handleToggleCollapse}
                onAssignCategory={async (friendId, categoryId) => {
                  try {
                    await assignFriendToCategory(categoryId, friendId);
                    fetchCategories();
                  } catch { /* silent */ }
                }}
                onRemoveFromCategory={async (friendId, categoryId) => {
                  try {
                    await removeFriendFromCategory(categoryId, friendId);
                    fetchCategories();
                  } catch { /* silent */ }
                }}
                onDeleteCategory={async (categoryId) => {
                  if (!confirm(t('friends.confirmDeleteCategory'))) return;
                  try {
                    await deleteFriendCategoryApi(categoryId);
                    fetchCategories();
                  } catch { /* silent */ }
                }}
                onRenameCategory={async (categoryId, newName) => {
                  try {
                    await updateFriendCategoryApi(categoryId, { name: newName });
                    fetchCategories();
                  } catch { /* silent */ }
                }}
              />
            )}
            {activeTab === 'requests' && (
              <FriendRequestsTab
                pendingRequests={pendingRequests}
                sentRequests={sentRequests}
                onAccept={handleAccept}
                onDecline={handleDecline}
              />
            )}
          </>
        )}
      </div>

      {/* Create Category Modal */}
      {showCreateCategory && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
          onClick={() => setShowCreateCategory(false)}
        >
          <div
            className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-dark-border">
              <h3 className="text-base font-semibold flex items-center gap-2">
                <FolderPlus size={16} />
                {t('friends.category')}
              </h3>
              <button onClick={() => setShowCreateCategory(false)} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1">{t('friends.categoryName')}</label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  maxLength={30}
                  placeholder={t('friends.categoryPlaceholder')}
                  className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateCategory();
                    if (e.key === 'Escape') setShowCreateCategory(false);
                  }}
                />
              </div>
              <button
                onClick={handleCreateCategory}
                disabled={!newCategoryName.trim()}
                className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-medium hover:bg-dark-text/80 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                {t('common.create')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DM creation is now auto (no nickname modal) */}
    </div>
  );
}

/* ---------- Categorized Friends Tab ---------- */

function CategorizedFriendsTab({
  friendships,
  currentUserId,
  categories,
  onRemove,
  onDM,
  onToggleCollapse,
  onAssignCategory,
  onRemoveFromCategory,
  onDeleteCategory,
  onRenameCategory,
}: {
  friendships: Friendship[];
  currentUserId: string;
  categories: FriendCategory[];
  onRemove: (friendId: string) => void;
  onDM: (friend: { id: string; nickname: string; avatarUrl: string | null; country?: string | null }) => void;
  onToggleCollapse: (categoryId: string, currentState: boolean) => void;
  onAssignCategory: (friendId: string, categoryId: string) => Promise<void>;
  onRemoveFromCategory: (friendId: string, categoryId: string) => Promise<void>;
  onDeleteCategory: (categoryId: string) => void;
  onRenameCategory: (categoryId: string, newName: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Extract the friend user from each friendship, merging dual-profile friends
  const friendMap = new Map<string, FriendUser & { _profileTypes: Set<string>; _anonNickname?: string | null; _anonAvatarUrl?: string | null }>();
  for (const f of friendships) {
    const friendUser = f.requesterId === currentUserId ? f.addressee : f.requester;
    const fu = friendUser || { id: f.requesterId === currentUserId ? f.addresseeId : f.requesterId, uniqueTag: '', nickname: '?', avatarUrl: null, statusText: '', lastActiveAt: new Date() };
    if (fu.id === currentUserId) continue;

    const existing = friendMap.get(fu.id);
    if (existing) {
      existing._profileTypes.add(f.profileType || 'main');
      if (f.profileType === 'anonymous' && fu.anonNickname) {
        existing._anonNickname = fu.anonNickname;
        existing._anonAvatarUrl = fu.anonAvatarUrl;
      }
    } else {
      const profileType = f.profileType || 'main';
      friendMap.set(fu.id, {
        ...fu,
        _profileTypes: new Set([profileType]),
        _anonNickname: profileType === 'anonymous' ? (fu.anonNickname || fu.nickname) : (fu as any).anonNickname,
        _anonAvatarUrl: profileType === 'anonymous' ? (fu.anonAvatarUrl || fu.avatarUrl) : (fu as any).anonAvatarUrl,
      });
    }
  }

  const allFriends = Array.from(friendMap.values()).map((fu) => {
    const hasBoth = fu._profileTypes.has('main') && fu._profileTypes.has('anonymous');
    const isAnonOnly = fu._profileTypes.has('anonymous') && !fu._profileTypes.has('main');
    return {
      ...fu,
      // If both profiles friended, show "메인닉네임(익명닉네임)"
      nickname: hasBoth && fu._anonNickname
        ? `${fu.nickname}(${fu._anonNickname})`
        : isAnonOnly && fu._anonNickname
          ? fu._anonNickname
          : fu.nickname,
      avatarUrl: isAnonOnly && fu._anonAvatarUrl ? fu._anonAvatarUrl : fu.avatarUrl,
      // Hide tag for anonymous-only friends
      uniqueTag: isAnonOnly ? '' : fu.uniqueTag,
      _isAnonOnly: isAnonOnly,
    };
  });

  if (allFriends.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary">
        <Users size={32} className="mb-2 opacity-50" />
        <p className="text-sm">{t('friends.noFriends')}</p>
        <p className="text-xs mt-1">{t('friends.noFriendsHint')}</p>
      </div>
    );
  }

  // Build a set of categorized friend IDs
  const categorizedFriendIds = new Set<string>();
  for (const cat of categories) {
    if (cat.friends) {
      for (const assignment of cat.friends) {
        categorizedFriendIds.add(assignment.friendUserId);
      }
    }
  }

  // Uncategorized friends
  const uncategorizedFriends = allFriends.filter((f) => !categorizedFriendIds.has(f.id));

  return (
    <div className="space-y-1">
      {/* Categorized sections */}
      {categories.map((category) => {
        const categoryFriendIds = new Set(category.friends?.map((a) => a.friendUserId) || []);
        const categoryFriends = allFriends.filter((f) => categoryFriendIds.has(f.id));

        return (
          <CategorySection
            key={category.id}
            category={category}
            friends={categoryFriends}
            allCategories={categories}
            onToggleCollapse={() => onToggleCollapse(category.id, category.isCollapsed)}
            onRemoveFriend={onRemove}
            onDM={onDM}
            onAssignCategory={onAssignCategory}
            onRemoveFromCategory={onRemoveFromCategory}
            onDeleteCategory={() => onDeleteCategory(category.id)}
            onRenameCategory={(newName) => onRenameCategory(category.id, newName)}
          />
        );
      })}

      {/* Uncategorized friends shown as flat list (no foldout) */}
      {uncategorizedFriends.map((friend) => (
        <FriendItem
          key={friend.id}
          friend={friend}
          allCategories={categories}
          currentCategoryId={null}
          onRemove={() => onRemove(friend.id)}
          onDM={() => onDM(friend)}
          onAssignCategory={onAssignCategory}
          onRemoveFromCategory={undefined}
        />
      ))}
    </div>
  );
}

/* ---------- Category Section ---------- */

function CategorySection({
  category,
  friends,
  allCategories,
  onToggleCollapse,
  onRemoveFriend,
  onDM,
  onAssignCategory,
  onRemoveFromCategory,
  onDeleteCategory,
  onRenameCategory,
}: {
  category: FriendCategory;
  friends: FriendUser[];
  allCategories: FriendCategory[];
  onToggleCollapse: () => void;
  onRemoveFriend: (friendId: string) => void;
  onDM: (friend: { id: string; nickname: string; avatarUrl: string | null; country?: string | null }) => void;
  onAssignCategory: (friendId: string, categoryId: string) => Promise<void>;
  onRemoveFromCategory: (friendId: string, categoryId: string) => Promise<void>;
  onDeleteCategory: () => void;
  onRenameCategory: (newName: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [showMenu, setShowMenu] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(category.name);
  const [isDragOver, setIsDragOver] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMenu]);

  const handleRename = async () => {
    if (renameValue.trim() && renameValue.trim() !== category.name) {
      await onRenameCategory(renameValue.trim());
    }
    setIsRenaming(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/friend-id')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setIsDragOver(true);
    }
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const friendId = e.dataTransfer.getData('application/friend-id');
    if (friendId) {
      await onAssignCategory(friendId, category.id);
    }
  };

  return (
    <div className="mb-1">
      {/* Category header */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex items-center gap-2 px-3 py-2.5 hover:bg-dark-bg-tertiary/50 transition-colors group ${
          isDragOver ? 'bg-dark-accent/20 ring-1 ring-dark-accent/50' : ''
        }`}
      >
        <button
          onClick={onToggleCollapse}
          className="p-0.5 text-dark-text-tertiary hover:text-dark-text transition-colors"
        >
          {category.isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>

        {isRenaming ? (
          <input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRename();
              if (e.key === 'Escape') { setIsRenaming(false); setRenameValue(category.name); }
            }}
            className="flex-1 px-1.5 py-0.5 bg-dark-bg-tertiary border border-dark-border rounded text-xs text-dark-text focus:outline-none focus:border-dark-text"
            autoFocus
            maxLength={30}
          />
        ) : (
          <span className="flex-1 text-sm font-semibold text-dark-text-secondary uppercase tracking-wider truncate">
            {category.name}
          </span>
        )}

        <span className="text-[10px] text-dark-text-tertiary">
          {friends.length}
        </span>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setShowMenu(!showMenu)}
            className="p-1 text-dark-text-tertiary hover:text-dark-text opacity-0 group-hover:opacity-100 transition-all rounded"
          >
            <MoreHorizontal size={14} />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-full mt-1 w-36 bg-dark-bg-elevated border border-dark-border rounded-lg shadow-lg z-50 py-1">
              <button
                onClick={() => { setShowMenu(false); setIsRenaming(true); setRenameValue(category.name); }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-dark-bg-tertiary transition-colors"
              >
                <Pencil size={12} className="text-dark-text-secondary" />
                {t('friends.rename')}
              </button>
              <button
                onClick={() => { setShowMenu(false); onDeleteCategory(); }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-dark-bg-tertiary transition-colors text-red-400"
              >
                <Trash2 size={12} />
                {t('common.delete')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Category friends */}
      {!category.isCollapsed && (
        <div className="ml-2" style={{ background: 'linear-gradient(90deg, rgba(255,255,255,0.01) 0%, transparent 100%)' }}>
          {friends.length === 0 ? (
            <p className="text-[11px] text-dark-text-tertiary px-3 py-2">
              {t('friends.noFriendsInCategory')}
            </p>
          ) : (
            friends.map((friend) => (
              <FriendItem
                key={friend.id}
                friend={friend}
                allCategories={allCategories}
                currentCategoryId={category.id}
                onRemove={() => onRemoveFriend(friend.id)}
                onDM={() => onDM(friend)}
                onAssignCategory={onAssignCategory}
                onRemoveFromCategory={() => onRemoveFromCategory(friend.id, category.id)}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Friend Item ---------- */

function FriendItem({
  friend,
  allCategories,
  currentCategoryId,
  onRemove,
  onDM,
  onAssignCategory,
  onRemoveFromCategory,
}: {
  friend: FriendUser;
  allCategories: FriendCategory[];
  currentCategoryId: string | null;
  onRemove: () => void;
  onDM: () => void;
  onAssignCategory: (friendId: string, categoryId: string) => Promise<void>;
  onRemoveFromCategory?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [showContextMenu, setShowContextMenu] = useState(false);
  const [contextPos, setContextPos] = useState({ x: 0, y: 0 });
  const menuRef = useRef<HTMLDivElement>(null);

  // Left-click interaction dropdown state (removed — avatar now navigates to profile)

  // More button dropdown state
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showContextMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowContextMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showContextMenu]);

  // Click-outside handler for the more button dropdown
  useEffect(() => {
    if (!showMoreMenu) return;
    const handler = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMoreMenu]);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowMoreMenu(false);
    let x = e.clientX;
    let y = e.clientY;
    // Keep menu in viewport
    if (x + 200 > window.innerWidth) x = window.innerWidth - 208;
    if (y + 200 > window.innerHeight) y = window.innerHeight - 208;
    setContextPos({ x, y });
    setShowContextMenu(true);
  };

  return (
    <>
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/friend-id', friend.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onContextMenu={handleContextMenu}
        onDoubleClick={onDM}
        className="group/friend flex items-center gap-3.5 px-4 py-3 mb-1 hover:bg-dark-bg-tertiary transition-colors cursor-pointer select-none"
        title="더블 클릭으로 채팅"
        style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%)' }}
      >
        {/* Avatar (click → profile, anon-only friends go to anon profile) */}
        <div
          onClick={() => navigate((friend as any)._isAnonOnly ? `/user/${friend.id}?profileType=anonymous` : `/user/${friend.id}`)}
          className="relative flex-shrink-0 cursor-pointer"
        >
          <div className="w-12 h-12 bg-dark-bg-tertiary flex items-center justify-center overflow-hidden hover:ring-2 hover:ring-dark-text/30 transition-all">
            {friend.avatarUrl ? (
              <img src={friend.avatarUrl} alt={friend.nickname} className="w-full h-full object-cover" />
            ) : (
              <span className="text-base font-bold text-dark-text-secondary">{friend.nickname[0]}</span>
            )}
          </div>
          <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 border-2 border-dark-bg ${
            isOnline(friend.lastActiveAt) ? 'bg-green-500' : 'bg-gray-500'
          }`} />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            {friend.country && <CountryFlag code={friend.country} size={18} title={friend.country} className="flex-shrink-0" />}
            <p className="text-base font-medium truncate">{friend.nickname}</p>
            {friend.uniqueTag && <span className="text-sm text-dark-text-tertiary flex-shrink-0">#{friend.uniqueTag}</span>}
          </div>
          {friend.statusText && (
            <p className="text-sm text-dark-text-secondary truncate mt-0.5">{friend.statusText}</p>
          )}
        </div>

        {/* Hover hint: chat icon appears on hover (Steam-style) */}
        <div className="hidden group-hover/friend:flex items-center gap-1 flex-shrink-0 mr-1">
          <button
            onClick={onDM}
            className="p-1.5 hover:bg-dark-bg-elevated transition-colors text-dark-text-tertiary hover:text-dark-text"
            title="채팅하기"
          >
            <MessageCircle size={15} />
          </button>
        </div>

        {/* Actions (more menu) */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <div className="relative" ref={moreMenuRef}>
            <button
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className="p-2 hover:bg-dark-bg-elevated transition-colors text-dark-text-tertiary hover:text-dark-text"
              title={t('common.more', '더보기')}
            >
              <MoreHorizontal size={16} />
            </button>
            {showMoreMenu && (
              <div className="absolute right-0 top-full mt-1 bg-dark-bg-elevated border border-dark-border shadow-xl z-50 py-1 min-w-[180px] anim-scale-in">
                <button
                  onClick={() => { setShowMoreMenu(false); navigate((friend as any)._isAnonOnly ? `/user/${friend.id}?profileType=anonymous` : `/user/${friend.id}`); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                >
                  <ExternalLink size={14} className="text-dark-text-secondary" />
                  <span>프로필 방문</span>
                </button>
                <button
                  onClick={() => { setShowMoreMenu(false); onDM(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                >
                  <MessageCircle size={14} className="text-dark-text-secondary" />
                  <span>채팅하기</span>
                </button>
                {allCategories.length > 0 && (
                  <>
                    <div className="my-1 border-t border-dark-border" />
                    <p className="px-4 py-1 text-[10px] text-dark-text-tertiary uppercase tracking-wider">카테고리</p>
                    {allCategories.map((cat) => (
                      <button
                        key={cat.id}
                        onClick={async () => {
                          setShowMoreMenu(false);
                          await onAssignCategory(friend.id, cat.id);
                        }}
                        className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors ${
                          cat.id === currentCategoryId ? 'text-dark-text font-medium' : 'text-dark-text-secondary'
                        }`}
                      >
                        {cat.id === currentCategoryId ? (
                          <span className="w-3.5 h-3.5 rounded-full bg-dark-text flex items-center justify-center">
                            <span className="w-2 h-2 rounded-full bg-dark-bg" />
                          </span>
                        ) : (
                          <span className="w-3.5 h-3.5 rounded-full border border-dark-border" />
                        )}
                        {cat.name}
                      </button>
                    ))}
                    {currentCategoryId && onRemoveFromCategory && (
                      <button
                        onClick={() => {
                          setShowMoreMenu(false);
                          onRemoveFromCategory();
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors text-dark-text-tertiary"
                      >
                        <X size={14} />
                        카테고리에서 제거
                      </button>
                    )}
                  </>
                )}
                <div className="my-1 border-t border-dark-border" />
                <button
                  onClick={() => { setShowMoreMenu(false); alert('차단 기능은 준비 중입니다.'); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Ban size={14} className="text-dark-text-secondary" />
                  <span>차단</span>
                </button>
                <button
                  onClick={() => { setShowMoreMenu(false); onRemove(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors text-red-400"
                >
                  <Trash2 size={14} />
                  <span>친구 삭제</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Context Menu (right-click) */}
      {showContextMenu && (
        <div
          ref={menuRef}
          className="fixed bg-dark-bg-elevated border border-dark-border rounded-xl shadow-xl z-[100] py-1 min-w-[180px]"
          style={{ left: contextPos.x, top: contextPos.y }}
        >
          <button
            onClick={() => { setShowContextMenu(false); navigate(`/user/${friend.id}`); }}
            className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
          >
            <ExternalLink size={14} className="text-dark-text-secondary" />
            <span>프로필 방문</span>
          </button>
          <button
            onClick={() => { setShowContextMenu(false); onDM(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
          >
            <MessageCircle size={14} className="text-dark-text-secondary" />
            {t('friends.sendDM')}
          </button>
          <div className="my-1 border-t border-dark-border" />
          {allCategories.length > 0 && (
            <>
              <p className="px-4 py-1 text-[10px] text-dark-text-tertiary uppercase tracking-wider">{t('friends.moveCategory')}</p>
              {allCategories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={async () => {
                    setShowContextMenu(false);
                    await onAssignCategory(friend.id, cat.id);
                  }}
                  className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors ${
                    cat.id === currentCategoryId ? 'text-dark-text font-medium' : 'text-dark-text-secondary'
                  }`}
                >
                  {cat.id === currentCategoryId ? (
                    <span className="w-3.5 h-3.5 rounded-full bg-dark-text flex items-center justify-center">
                      <span className="w-2 h-2 rounded-full bg-dark-bg" />
                    </span>
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full border border-dark-border" />
                  )}
                  {cat.name}
                </button>
              ))}
              {currentCategoryId && onRemoveFromCategory && (
                <button
                  onClick={() => {
                    setShowContextMenu(false);
                    onRemoveFromCategory();
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors text-dark-text-tertiary"
                >
                  <X size={14} />
                  {t('friends.removeFromCategory')}
                </button>
              )}
              <div className="my-1 border-t border-dark-border" />
            </>
          )}
          <button
            onClick={() => { setShowContextMenu(false); onRemove(); }}
            className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors text-red-400"
          >
            <Trash2 size={14} />
            {t('friends.deleteFriend')}
          </button>
        </div>
      )}
    </>
  );
}

/* ---------- Friend Requests Tab (unified pending + sent with foldable sections) ---------- */

function FriendRequestsTab({
  pendingRequests,
  sentRequests,
  onAccept,
  onDecline,
}: {
  pendingRequests: Friendship[];
  sentRequests: Friendship[];
  onAccept: (friendshipId: string) => void;
  onDecline: (friendshipId: string) => void;
}) {
  const { t } = useTranslation();
  const [pendingOpen, setPendingOpen] = useState(true);
  const [sentOpen, setSentOpen] = useState(true);

  if (pendingRequests.length === 0 && sentRequests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary">
        <UserPlus size={32} className="mb-2 opacity-50" />
        <p className="text-sm">{t('friends.noPendingRequests')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {/* Pending (received) requests fold */}
      <div>
        <button
          onClick={() => setPendingOpen(!pendingOpen)}
          className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-dark-bg-tertiary/50 transition-colors group "
        >
          <span className="p-0.5 text-dark-text-tertiary group-hover:text-dark-text transition-colors">
            {pendingOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
          <span className="flex-1 text-sm font-semibold text-dark-text-secondary uppercase tracking-wider text-left">
            {t('friends.pending')}
          </span>
          <span className="text-[10px] text-dark-text-tertiary">
            {pendingRequests.length}
          </span>
        </button>

        {pendingOpen && (
          <div className="ml-2" style={{ background: 'linear-gradient(90deg, rgba(255,255,255,0.01) 0%, transparent 100%)' }}>
            {pendingRequests.length === 0 ? (
              <p className="text-[11px] text-dark-text-tertiary px-3 py-2">
                {t('friends.noPendingRequests')}
              </p>
            ) : (
              pendingRequests.map((req) => {
                const user = req.requester;
                if (!user) return null;
                return (
                  <div
                    key={req.id}
                    className="flex items-center gap-3.5 px-4 py-3 mb-1 hover:bg-dark-bg-tertiary transition-colors"
                    style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%)' }}
                  >
                    <div className="w-12 h-12 bg-dark-bg-tertiary flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt={user.nickname} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-base font-bold text-dark-text-secondary">{user.nickname[0]}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-base font-medium truncate">{user.nickname}</p>
                        {req.profileType !== 'anonymous' && user.uniqueTag && (
                          <span className="text-sm text-dark-text-tertiary flex-shrink-0">#{user.uniqueTag}</span>
                        )}
                        {req.profileType === 'anonymous' && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-purple-600/20 text-purple-400 font-medium">익명</span>
                        )}
                      </div>
                      <p className="text-sm text-dark-text-tertiary mt-0.5">{t('friends.sentFriendRequest')}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        onClick={() => onAccept(req.id)}
                        className="px-4 py-2 bg-dark-text text-dark-bg text-sm font-medium hover:bg-dark-text/80 transition-colors"
                      >
                        {t('friends.accept')}
                      </button>
                      <button
                        onClick={() => onDecline(req.id)}
                        className="px-4 py-2 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-medium hover:bg-dark-bg-elevated transition-colors"
                      >
                        {t('friends.decline')}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Sent requests fold */}
      <div>
        <button
          onClick={() => setSentOpen(!sentOpen)}
          className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-dark-bg-tertiary/50 transition-colors group "
        >
          <span className="p-0.5 text-dark-text-tertiary group-hover:text-dark-text transition-colors">
            {sentOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
          <span className="flex-1 text-sm font-semibold text-dark-text-secondary uppercase tracking-wider text-left">
            {t('friends.sent')}
          </span>
          <span className="text-[10px] text-dark-text-tertiary">
            {sentRequests.length}
          </span>
        </button>

        {sentOpen && (
          <div className="ml-2" style={{ background: 'linear-gradient(90deg, rgba(255,255,255,0.01) 0%, transparent 100%)' }}>
            {sentRequests.length === 0 ? (
              <p className="text-[11px] text-dark-text-tertiary px-3 py-2">
                {t('friends.noSentRequests')}
              </p>
            ) : (
              sentRequests.map((req) => {
                const user = req.addressee;
                if (!user) return null;
                return (
                  <div
                    key={req.id}
                    className="flex items-center gap-3.5 px-4 py-3 mb-1 hover:bg-dark-bg-tertiary transition-colors"
                    style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%)' }}
                  >
                    <div className="w-12 h-12 bg-dark-bg-tertiary flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt={user.nickname} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-base font-bold text-dark-text-secondary">{user.nickname[0]}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-base font-medium truncate">{user.nickname}</p>
                        {req.profileType !== 'anonymous' && user.uniqueTag && (
                          <span className="text-sm text-dark-text-tertiary flex-shrink-0">#{user.uniqueTag}</span>
                        )}
                        {req.profileType === 'anonymous' && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-purple-600/20 text-purple-400 font-medium">익명</span>
                        )}
                      </div>
                    </div>
                    <span className="px-3 py-1.5 bg-dark-bg-tertiary text-dark-text-tertiary rounded-full text-sm flex-shrink-0">
                      {t('friends.waiting')}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* DM Nickname Modal removed — DMs now auto-create with main profile */
