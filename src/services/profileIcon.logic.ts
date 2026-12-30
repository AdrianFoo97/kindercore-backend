// A person's favourite icon on their Home card (My Profile; ADR 0078): one key from one fixed set. The browser's
// constants/favouriteIcons.ts holds the same keys in the same order with their pictures; profileIcons.parity.test.ts
// keeps the two equal. A key is never renamed or removed (a stored choice would turn back into the seedling); the set
// only grows, added to both lists. Pure — no database.

export const PROFILE_ICONS = [
  'seedling', 'leaf', 'clover', 'tree', 'lotus', 'feather',
  'sun', 'moon', 'cloud', 'rainbow', 'snowflake', 'mountain-sun',
  'cat', 'dog', 'paw', 'fish', 'dove', 'frog',
  'hippo', 'horse', 'kiwi', 'otter', 'cow', 'dragon',
  'warm-drink', 'ice-cream', 'apple', 'lemon', 'carrot', 'cookie',
  'music', 'guitar', 'headphones', 'palette', 'paintbrush', 'drum',
  'heart', 'smile', 'rocket', 'beach', 'bicycle', 'football',
] as const;

export type ProfileIcon = (typeof PROFILE_ICONS)[number];

/** Never chosen, or a key no longer in the set. */
export const DEFAULT_PROFILE_ICON: ProfileIcon = 'seedling';

const KEYS: ReadonlySet<string> = new Set(PROFILE_ICONS);

export const isProfileIcon = (key: unknown): key is ProfileIcon => typeof key === 'string' && KEYS.has(key);

/** The icon to show for a stored value: the seedling for null or an unknown key. */
export const profileIconOf = (stored: string | null | undefined): ProfileIcon => (isProfileIcon(stored) ? stored : DEFAULT_PROFILE_ICON);

export const PROFILE_ICON_PROBLEM = 'Choose an icon from the list.';
