import { create } from 'zustand';

import { productById } from './martData';

export interface CartLine {
  productId: number;
  size: number;
  qty: number;
}

interface MartState {
  cart: CartLine[];
  wishlist: number[];
  add: (productId: number, size: number, qty: number) => void;
  setQty: (index: number, qty: number) => void;
  remove: (index: number) => void;
  clear: () => void;
  toggleWish: (productId: number) => void;
}

/** In-memory cart and wishlist for the AgriMart preview. They move to the server with the shop backend. */
export const useMartStore = create<MartState>((set) => ({
  cart: [],
  wishlist: [],
  add: (productId, size, qty) =>
    set((s) => {
      const i = s.cart.findIndex((l) => l.productId === productId && l.size === size);
      if (i >= 0) return { cart: s.cart.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l)) };
      return { cart: [...s.cart, { productId, size, qty }] };
    }),
  setQty: (index, qty) => set((s) => ({ cart: s.cart.map((l, j) => (j === index ? { ...l, qty: Math.max(1, qty) } : l)) })),
  remove: (index) => set((s) => ({ cart: s.cart.filter((_, j) => j !== index) })),
  clear: () => set({ cart: [] }),
  toggleWish: (productId) =>
    set((s) => ({ wishlist: s.wishlist.includes(productId) ? s.wishlist.filter((x) => x !== productId) : [...s.wishlist, productId] })),
}));

export const cartCount = (cart: CartLine[]) => cart.reduce((n, l) => n + l.qty, 0);

export function cartTotals(cart: CartLine[]) {
  let mrp = 0;
  let pay = 0;
  for (const l of cart) {
    const s = productById(l.productId).sizes[l.size];
    mrp += s.mrp * l.qty;
    pay += s.price * l.qty;
  }
  const delivery = pay === 0 || pay >= 1500 ? 0 : 60;
  return { mrp, pay, delivery, save: mrp - pay, total: pay + delivery };
}
