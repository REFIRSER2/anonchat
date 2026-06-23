import { NavLink } from 'react-router-dom';
import { Smile, Megaphone, LayoutGrid } from 'lucide-react';

const menuItems = [
  { to: '/boards', icon: <LayoutGrid size={22} />, label: '커뮤니티', desc: '커뮤니티 목록' },
  { to: '/emoji-market', icon: <Smile size={22} />, label: '이모지 마켓', desc: '이모지 구매 및 관리' },
  { to: '/notices', icon: <Megaphone size={22} />, label: '공지사항', desc: '앱 공지 및 업데이트' },
];

export default function MorePage() {
  return (
    <div className="flex flex-col h-full bg-dark-bg text-dark-text">
      <div className="px-4 py-3 border-b border-dark-border flex-shrink-0">
        <h2 className="text-lg font-bold">더보기</h2>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <div className="space-y-1">
          {menuItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3.5 transition-colors ${
                  isActive
                    ? 'bg-blue-500/10 text-blue-400'
                    : 'hover:bg-dark-bg-tertiary text-dark-text'
                }`
              }
            >
              <div className="w-10 h-10 bg-dark-bg-tertiary flex items-center justify-center flex-shrink-0">
                {item.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{item.label}</p>
                <p className="text-xs text-dark-text-tertiary">{item.desc}</p>
              </div>
            </NavLink>
          ))}
        </div>
      </div>
    </div>
  );
}
