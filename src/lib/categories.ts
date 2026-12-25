import type Ionicons from '@expo/vector-icons/Ionicons';
import { useSyncExternalStore, type ComponentProps } from 'react';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Built-in ids are fixed strings; custom categories get `cat-<timestamp>` ids. */
export type CategoryId = string;
export type ExpenseCategoryId = string;

/** A transfer moves money between two accounts and is neither spending nor income. */
export type TxType = 'expense' | 'income' | 'transfer';
export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: CategoryId;
  label: string;
  icon: IconName;
  color: string;
  /** 'deleted' marks a saved row for a built-in the user removed; it is never shown. */
  kind: CategoryKind | 'transfer' | 'deleted';
  custom?: boolean;
};

// Pastel set borrowed from the wellness pins (lilac, butter, blush, mint).
const BUILT_IN: Category[] = [
  { id: 'food', label: 'Food & Dining', icon: 'fast-food-outline', color: '#FFCF5C', kind: 'expense' },
  { id: 'transport', label: 'Transport', icon: 'car-outline', color: '#BBA8FF', kind: 'expense' },
  { id: 'shopping', label: 'Shopping', icon: 'bag-handle-outline', color: '#FFA3C0', kind: 'expense' },
  { id: 'bills', label: 'Bills', icon: 'flash-outline', color: '#86DCAB', kind: 'expense' },
  { id: 'education', label: 'Education', icon: 'school-outline', color: '#A9C1FF', kind: 'expense' },
  { id: 'fun', label: 'Entertainment', icon: 'film-outline', color: '#86CBFF', kind: 'expense' },
  { id: 'health', label: 'Health', icon: 'heart-outline', color: '#FFAA7A', kind: 'expense' },
  { id: 'other', label: 'Other', icon: 'ellipsis-horizontal-circle-outline', color: '#C9CCD3', kind: 'expense' },
  { id: 'salary', label: 'Salary', icon: 'briefcase-outline', color: '#9BE7C4', kind: 'income' },
  { id: 'freelance', label: 'Freelance', icon: 'laptop-outline', color: '#C9F07A', kind: 'income' },
  { id: 'allowance', label: 'Allowance', icon: 'gift-outline', color: '#FFD89B', kind: 'income' },
  { id: 'other_income', label: 'Other income', icon: 'add-circle-outline', color: '#B8E6D0', kind: 'income' },
];

export const TRANSFER_CATEGORY: Category = {
  id: 'transfer',
  label: 'Transfer',
  icon: 'swap-horizontal',
  color: '#D5D9E0',
  kind: 'transfer',
};

/** Preferred new home for transactions whose category is deleted. */
const FALLBACK_CATEGORY: Record<CategoryKind, CategoryId> = { expense: 'other', income: 'other_income' };

export const isBuiltIn = (id: CategoryId) => BUILT_IN.some((c) => c.id === id) || id === TRANSFER_CATEGORY.id;

/** True for a built-in still under its own name, so wording written for it fits. */
export const keepsName = (id: CategoryId) => BUILT_IN.some((c) => c.id === id && c.label === categoryOf(id).label);

/** Choices offered when creating a custom category. */
export const CATEGORY_ICONS: IconName[] = [
  'cafe-outline', 'restaurant-outline', 'cart-outline', 'home-outline', 'bus-outline', 'airplane-outline',
  'school-outline', 'book-outline', 'medkit-outline', 'fitness-outline', 'paw-outline', 'shirt-outline',
  'game-controller-outline', 'musical-notes-outline', 'phone-portrait-outline', 'wifi-outline',
  'water-outline', 'construct-outline', 'gift-outline', 'heart-outline', 'people-outline', 'happy-outline',
  'cash-outline', 'trending-up-outline', 'storefront-outline', 'leaf-outline', 'car-sport-outline', 'sparkles-outline',
];
/** The usual icons, plus a built-in category's own icon when the list lacks it. */
export const iconChoices = (id?: CategoryId) => withOriginal(CATEGORY_ICONS, BUILT_IN.find((c) => c.id === id)?.icon);
export const colorChoices = (id?: CategoryId) => withOriginal(CATEGORY_COLORS, BUILT_IN.find((c) => c.id === id)?.color);
function withOriginal<V>(list: V[], original?: V) {
  return original === undefined || list.includes(original) ? list : [original, ...list];
}
export const CATEGORY_COLORS = [
  '#FFCF5C', '#BBA8FF', '#FFA3C0', '#86DCAB', '#86CBFF', '#FFAA7A', '#A9C1FF', '#C9F07A', '#FF8A8A', '#7FE0E0', '#E1B5FF', '#C9CCD3',
];

// The active set: built-ins (with any edits the user saved under the same id) plus custom
// categories, both loaded from the database by the store. Kept at module
// level like the currency, so plain helpers can resolve ids without a hook. Screens re-render
// on change because the tab navigator is keyed by the category version.
let builtIn: Category[] = BUILT_IN;
let custom: Category[] = [];
let byId = new Map<CategoryId, Category>();
const listeners = new Set<() => void>();
function rebuild() {
  byId = new Map([...builtIn, TRANSFER_CATEGORY, ...custom].map((c) => [c.id, c]));
  listeners.forEach((notify) => notify());
}
rebuild();

/** Takes every saved category row: edits to and removals of built-ins, and custom categories. */
export function setSavedCategories(list: Category[]) {
  const saved = new Map(list.map((c) => [c.id, c]));
  builtIn = BUILT_IN.filter((c) => saved.get(c.id)?.kind !== 'deleted').map((c) => {
    const edit = saved.get(c.id);
    return edit ? { ...c, label: edit.label, icon: edit.icon, color: edit.color } : c;
  });
  custom = list.filter((c) => !isBuiltIn(c.id)).map((c) => ({ ...c, custom: true }));
  rebuild();
}

/** Never undefined: an unknown id (say, from a deleted category) shows as "Other". */
export function categoryOf(id: CategoryId): Category {
  return byId.get(id) ?? byId.get('other') ?? BUILT_IN.find((c) => c.id === 'other')!;
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

/** categoryOf for components. React Compiler caches categoryOf(id) by id, so an edit would not show. */
export function useCategory(id: CategoryId): Category {
  const get = () => categoryOf(id);
  return useSyncExternalStore(subscribe, get, get);
}

export const expenseCategories = () => [...builtIn, ...custom].filter((c) => c.kind === 'expense');
export const incomeCategories = () => [...builtIn, ...custom].filter((c) => c.kind === 'income');

/** Suggested home for a category's transactions if it is deleted. Undefined for the last one of its kind. */
export function fallbackFor(category: Category): Category | undefined {
  if (category.kind !== 'expense' && category.kind !== 'income') return undefined;
  const rest = (category.kind === 'expense' ? expenseCategories() : incomeCategories()).filter((c) => c.id !== category.id);
  return rest.find((c) => c.id === FALLBACK_CATEGORY[category.kind as CategoryKind]) ?? rest[0];
}
