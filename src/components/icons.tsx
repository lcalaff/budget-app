import {
  Baby, Banknote, Book, Briefcase, Building2, Bus, Car, CircleDollarSign, Clapperboard, Coffee, CreditCard,
  Dog, Droplet, Dumbbell, Ellipsis, Fuel, Gamepad2, Gift, GraduationCap, Hammer, HandCoins, HeartPulse, House,
  Landmark, Music, PiggyBank, Pill, Plane, Receipt, Repeat, Scissors, Shield, Shirt, ShoppingBag, ShoppingCart,
  Smartphone, Sparkles, Stethoscope, Tag, TrendingUp, Utensils, Wifi, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  Banknote, HandCoins, CircleDollarSign, TrendingUp, Briefcase, Landmark,
  House, Building2, Zap, Droplet, Wifi, Smartphone, Repeat, Receipt, CreditCard,
  Car, Fuel, Shield, Wrench, Bus, Plane,
  ShoppingCart, Utensils, Coffee,
  HeartPulse, Stethoscope, Pill, Dumbbell, Scissors,
  ShoppingBag, Shirt, Gift, Sparkles, Clapperboard, Gamepad2, Music, Book, GraduationCap,
  Baby, Dog, Hammer, PiggyBank, Tag, Ellipsis,
};

export const ICON_NAMES = Object.keys(ICONS);

export const COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#16a34a', '#14b8a6',
  '#0d9488', '#06b6d4', '#0ea5e9', '#2563eb', '#6366f1', '#7c3aed', '#8b5cf6', '#a855f7',
  '#d946ef', '#ec4899', '#f43f5e', '#a16207', '#78716c', '#64748b',
];

export const ACCENTS = ['#6d28d9', '#db2777', '#2563eb', '#0d9488', '#16a34a', '#ea580c', '#dc2626', '#334155'];

export function CategoryIcon({
  icon,
  color,
  size = 40,
}: {
  icon: string;
  color: string;
  size?: number;
}) {
  const Icon = ICONS[icon] ?? Tag;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-2xl"
      style={{ width: size, height: size, background: color + '22', color }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}
