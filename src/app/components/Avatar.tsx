import { BadgeCheck } from 'lucide-react';
import type { UserProfile } from '../../shared/types';

interface AvatarProps {
  user?: Partial<UserProfile> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showOnline?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export function Avatar({ user, size = 'md', showOnline = false }: AvatarProps) {
  const initials = (user?.displayName || user?.username || 'FC')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]}`}>
      {user?.avatarUrl ? (
        <img
          src={user.avatarUrl}
          alt={user.displayName || 'Scholar avatar'}
          referrerPolicy="no-referrer"
          className="w-full h-full rounded-full object-cover border border-[#2A2A35] bg-[#1B1B21]"
        />
      ) : (
        <div
          aria-label={user?.displayName || 'Scholar avatar'}
          className="w-full h-full rounded-full bg-gradient-to-br from-[#23232C] to-[#15151A] border border-[#2F2F3B] flex items-center justify-center font-display font-semibold text-zinc-200 select-none"
        >
          {initials}
        </div>
      )}
      {showOnline && user?.isOnline && user?.privacy?.showOnlineStatus !== false && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#141418]"
        />
      )}
    </div>
  );
}

export function VerifiedIcon({ verified }: { verified?: boolean }) {
  if (!verified) return null;
  return (
    <BadgeCheck
      className="w-4 h-4 shrink-0 inline-block"
      style={{ color: 'var(--fc-accent)' }}
      aria-label="Verified scholar"
    />
  );
}
