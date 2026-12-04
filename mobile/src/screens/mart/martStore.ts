import { create } from 'zustand';

import { getMartCart, removeMartCartItem, setMartCartItem } from '../../api/endpoints';
import type { MartCartOut } from '../../api/types';

interface MartState {
  /** The farmer's cart on the server; null until it has been loaded once. */
  cart: MartCartOut | null;
  /** Products the farmer saved with the heart. Kept on this phone only. */
  wishlist: string[];
  reload: () => Promise<void>;
  /** Adds `qty` of a pack size. Throws the API error (e.g. insufficient_stock) so the screen can say why. */
  add: (variantId: string, qty: number) => Promise<void>;
  setQty: (variantId: string, qty: number) => Promise<void>;
  remove: (variantId: string) => Promise<void>;
  clear: () => void;
  toggleWish: (productId: string) => void;
}

export const useMartStore = create<MartState>((set, get) => ({
  cart: null,
  wishlist: [],
  reload: async () => set({ cart: await getMartCart() }),
  add: async (variantId, qty) => {
    const have = get().cart?.items.find((l) => l.variant_id === variantId)?.quantity ?? 0;
    set({ cart: await setMartCartItem(variantId, have + qty) });
  },
  setQty: async (variantId, qty) => set({ cart: await setMartCartItem(variantId, qty) }),
  remove: async (variantId) => set({ cart: await removeMartCartItem(variantId) }),
  clear: () => set({ cart: null }),
  toggleWish: (productId) =>
    set((s) => ({ wishlist: s.wishlist.includes(productId) ? s.wishlist.filter((x) => x !== productId) : [...s.wishlist, productId] })),
}));

export const cartCount = (cart: MartCartOut | null) => cart?.item_count ?? 0;
