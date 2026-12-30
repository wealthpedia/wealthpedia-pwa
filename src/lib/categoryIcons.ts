import {
  Baby,
  Banknote,
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Dumbbell,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  PawPrint,
  PiggyBank,
  Plane,
  Repeat,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrainFront,
  TrendingUp,
  Utensils,
  Gamepad2,
  Zap,
} from 'lucide-react';
import type { CategoryType } from '../types';

export interface CategoryIconDef {
  key: string;
  label: string;
  icon: typeof ShoppingBag;
}

export const CATEGORY_ICONS: CategoryIconDef[] = [
  { key: 'shopping_bag', label: 'Shopping bag', icon: ShoppingBag },
  { key: 'local_cafe', label: 'Coffee and dining', icon: Coffee },
  { key: 'home', label: 'Home', icon: Home },
  { key: 'directions_transit', label: 'Transit', icon: TrainFront },
  { key: 'payments', label: 'Payments', icon: Banknote },
  { key: 'trending_up', label: 'Investments', icon: TrendingUp },
  { key: 'medical_services', label: 'Health', icon: HeartPulse },
  { key: 'flight', label: 'Travel', icon: Plane },
  { key: 'school', label: 'Education', icon: GraduationCap },
  { key: 'fitness_center', label: 'Fitness', icon: Dumbbell },
  { key: 'subscriptions', label: 'Subscriptions', icon: Repeat },
  { key: 'work', label: 'Work', icon: Briefcase },
  { key: 'restaurant', label: 'Dining', icon: Utensils },
  { key: 'local_grocery_store', label: 'Groceries', icon: ShoppingCart },
  { key: 'directions_car', label: 'Car and fuel', icon: Car },
  { key: 'bolt', label: 'Utilities', icon: Zap },
  { key: 'savings', label: 'Savings', icon: PiggyBank },
  { key: 'account_balance', label: 'Banking', icon: Landmark },
  { key: 'credit_card', label: 'Credit card', icon: CreditCard },
  { key: 'pets', label: 'Pets', icon: PawPrint },
  { key: 'child_care', label: 'Family and kids', icon: Baby },
  { key: 'checkroom', label: 'Clothing', icon: Shirt },
  { key: 'sports_esports', label: 'Entertainment', icon: Gamepad2 },
  { key: 'redeem', label: 'Gifts', icon: Gift },
];

const ICON_MAP = new Map<string, typeof ShoppingBag>(
  CATEGORY_ICONS.map((d) => [d.key, d.icon])
);

const STORAGE_KEY = 'wealthpedia.categoryIcons';

function readIconStore(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getSavedCategoryIconKey(categoryId: string): string | null {
  const store = readIconStore();
  return store[categoryId] ?? null;
}

export function saveCategoryIconKey(categoryId: string, iconKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = readIconStore();
    store[categoryId] = iconKey;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteCategoryIconKey(categoryId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = readIconStore();
    if (categoryId in store) {
      delete store[categoryId];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // Ignore storage errors
  }
}

export function inferCategoryIconKey(name: string, type: CategoryType): string {
  const n = name.toLowerCase();
  if (n.includes('grocer') || n.includes('mart') || n.includes('supermarket')) return 'local_grocery_store';
  if (n.includes('shop') || n.includes('amazon') || n.includes('flipkart')) return 'shopping_bag';
  if (n.includes('coffee') || n.includes('cafe') || n.includes('tea')) return 'local_cafe';
  if (n.includes('din') || n.includes('food') || n.includes('swiggy') || n.includes('zomato') || n.includes('eat')) return 'restaurant';
  if (n.includes('rent') || n.includes('hous') || n.includes('home')) return 'home';
  if (n.includes('util') || n.includes('electr') || n.includes('bill') || n.includes('wifi') || n.includes('power')) return 'bolt';
  if (n.includes('metro') || n.includes('transit') || n.includes('bus') || n.includes('train')) return 'directions_transit';
  if (n.includes('car') || n.includes('fuel') || n.includes('petrol') || n.includes('cab') || n.includes('uber') || n.includes('auto')) return 'directions_car';
  if (n.includes('travel') || n.includes('flight') || n.includes('vacat') || n.includes('trip')) return 'flight';
  if (n.includes('gym') || n.includes('fit') || n.includes('sport')) return 'fitness_center';
  if (n.includes('health') || n.includes('medic') || n.includes('insur') || n.includes('doctor')) return 'medical_services';
  if (n.includes('educ') || n.includes('school') || n.includes('course') || n.includes('book')) return 'school';
  if (n.includes('subscr') || n.includes('netflix') || n.includes('spotify')) return 'subscriptions';
  if (n.includes('freelance') || n.includes('business') || n.includes('consult') || n.includes('bonus') || n.includes('work')) return 'work';
  if (n.includes('card') || n.includes('emi') || n.includes('loan')) return 'credit_card';
  if (n.includes('pet') || n.includes('dog') || n.includes('cat')) return 'pets';
  if (n.includes('kid') || n.includes('child') || n.includes('family') || n.includes('baby')) return 'child_care';
  if (n.includes('cloth') || n.includes('fashion') || n.includes('apparel')) return 'checkroom';
  if (n.includes('entertain') || n.includes('movie') || n.includes('game')) return 'sports_esports';
  if (n.includes('gift') || n.includes('donat') || n.includes('wedding')) return 'redeem';
  if (n.includes('bank') || n.includes('tax')) return 'account_balance';
  if (n.includes('sav')) return 'savings';
  if (type === 'Income' || n.includes('salary') || n.includes('payroll') || n.includes('dividend')) return 'payments';
  if (type === 'Investment' || n.includes('invest') || n.includes('fund') || n.includes('sip') || n.includes('etf') || n.includes('stock') || n.includes('mutual') || n.includes('gold')) return 'trending_up';
  return 'shopping_bag';
}

export function resolveCategoryIcon(categoryId: string, name: string, type: CategoryType) {
  const saved = getSavedCategoryIconKey(categoryId);
  if (saved && ICON_MAP.has(saved)) return ICON_MAP.get(saved)!;
  const inferred = inferCategoryIconKey(name, type);
  return ICON_MAP.get(inferred) ?? Tag;
}
