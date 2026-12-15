import {
  Bus,
  HeartPulse,
  Home,
  PiggyBank,
  Sparkles,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';

import type { BudgetCategory } from '../models';
import { colors } from '../theme';

export interface CategoryMeta {
  label: string;
  color: string;
  icon: LucideIcon;
}

export const CATEGORY_META: Record<BudgetCategory, CategoryMeta> = {
  food: { label: 'Food', color: colors.lime, icon: Utensils },
  utilities: { label: 'Utilities', color: colors.lavender, icon: Zap },
  savings: { label: 'Savings', color: colors.pink, icon: PiggyBank },
  transport: { label: 'Transport', color: colors.sky, icon: Bus },
  household: { label: 'Household', color: colors.sky, icon: Home },
  health: { label: 'Health', color: colors.pink, icon: HeartPulse },
  other: { label: 'Other', color: colors.lavender, icon: Sparkles },
};

export const BUBBLE_PALETTE = [
  colors.lime,
  colors.lavender,
  colors.pink,
  colors.sky,
] as const;
