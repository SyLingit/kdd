import avatarAi1 from '../../assets/images/avatar-ai-1.jpg';
import avatarAi2 from '../../assets/images/avatar-ai-2.jpg';
import avatarAi3 from '../../assets/images/avatar-ai-3.jpg';
import avatarPlayer from '../../assets/images/avatar-player.jpg';
import type { PatternKey, SeatIndex, Wind } from '../../engine/types.ts';

export interface SeatProfile {
  seat: SeatIndex;
  name: string;
  title: string;
  avatar: string;
}

export const SEAT_PROFILES: Record<SeatIndex, SeatProfile> = {
  0: { seat: 0, name: '你（主家）', title: '太原雀神', avatar: avatarPlayer },
  1: { seat: 1, name: '晋商老陈', title: '茶道名家', avatar: avatarAi1 },
  2: { seat: 2, name: '玉兰姐姐', title: '雅室常客', avatar: avatarAi2 },
  3: { seat: 3, name: '白掌柜', title: '老街掌柜', avatar: avatarAi3 },
};

export const WIND_LABELS: Record<Wind, string> = {
  east: '东',
  north: '北',
  west: '西',
  south: '南',
};

export const PATTERN_LABELS: Record<PatternKey, { name: string; mult: string }> = {
  ping_hu: { name: '平胡', mult: '×1' },
  pure_suit: { name: '清一色', mult: '×2' },
  pure_straight: { name: '一条龙', mult: '×2' },
  seven_pairs: { name: '七小对', mult: '×2' },
  luxury_seven_pairs: { name: '豪华七对', mult: '×4' },
  double_luxury_seven_pairs: { name: '双豪华七对', mult: '×8' },
  triple_luxury_seven_pairs: { name: '三豪华七对', mult: '×12' },
  thirteen_orphans: { name: '十三幺', mult: '×4' },
};
