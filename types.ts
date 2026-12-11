export type ContestantKey = 'bibi' | 'gadi';

export interface GiftDefinition {
  id: string;
  name: string; // Internal name for matching TikTok events
  aliases: string[]; // Match variations like 'donut', 'flying_jets'
  target: ContestantKey;
  points: number;
  image: string;
  effect: 'pop' | 'shake' | 'confetti' | 'mega';
  color: string;
}

export interface FloatingParticle {
  id: string;
  target: ContestantKey;
  pointsText: string;
  image: string;
  xPercent: number; // 0 to 100
  yPercent: number;
  effect: 'pop' | 'shake' | 'confetti' | 'mega';
}

export interface GiftAlert {
  id: string;
  sender: string;
  giftName: string;
  count: number;
  target: ContestantKey;
  points: number;
  icon: string;
}
