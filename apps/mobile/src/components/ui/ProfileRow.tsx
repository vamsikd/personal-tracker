import React from 'react';

import { Avatar, type AvatarProps } from './Avatar';
import { Badge, type BadgeProps } from './Badge';
import { ListRow } from './ListRow';

export interface ProfileRowProps {
  name?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  badgeLabel?: string;
  badgeVariant?: BadgeProps['variant'];
  avatarSize?: AvatarProps['size'];
  className?: string;
}

export function ProfileRow({
  name,
  email,
  photoUrl,
  badgeLabel,
  badgeVariant = 'default',
  avatarSize = 'md',
  className,
}: ProfileRowProps) {
  return (
    <ListRow
      icon={<Avatar name={name} email={email} photoUrl={photoUrl} size={avatarSize} />}
      title={name ?? email ?? 'Signed-in Account'}
      subtitle={email ?? undefined}
      rightSlot={
        badgeLabel ? <Badge label={badgeLabel} variant={badgeVariant} /> : undefined
      }
      className={className}
    />
  );
}
