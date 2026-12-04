import type { LucideIcon } from 'lucide-react-native';
import { Bug, Droplets, Leaf, Package, Shapes, Sprout, Wheat, Wrench } from 'lucide-react-native';

/**
 * AgriMart sample data: layout only. When the shop backend is connected, these come from the API
 * (products, pack sizes with stock, who delivers, the proofs vendors upload).
 */

export type CategoryId = 'seeds' | 'fertilizers' | 'pesticides' | 'organic' | 'tools' | 'irrigation' | 'feed' | 'all';

export interface MartCategory {
  id: CategoryId;
  /** Name in English (te translation lives in the locale files under mart.categories). */
  name: string;
  icon: LucideIcon;
}

export const CATEGORIES: MartCategory[] = [
  { id: 'seeds', name: 'Seeds', icon: Sprout },
  { id: 'fertilizers', name: 'Fertilizers', icon: Package },
  { id: 'pesticides', name: 'Pesticides', icon: Bug },
  { id: 'organic', name: 'Organic', icon: Leaf },
  { id: 'tools', name: 'Tools', icon: Wrench },
  { id: 'irrigation', name: 'Irrigation', icon: Droplets },
  { id: 'feed', name: 'Animal feed', icon: Wheat },
  { id: 'all', name: 'See all', icon: Shapes },
];

export interface PackSize {
  label: string;
  price: number;
  mrp: number;
  stock: number;
}

export interface MartProduct {
  id: number;
  category: Exclude<CategoryId, 'organic' | 'all'>;
  name: string;
  brand: string;
  icon: LucideIcon;
  /** Tile colour behind the product picture until real photos are connected. */
  tint: 'leaf' | 'sun' | 'clay' | 'sky' | 'water' | 'stone';
  /** Who delivers: Annadata itself or the vendor who sells it. */
  deliveredBy: 'annadata' | 'vendor';
  seller?: string;
  crop: string;
  organic?: boolean;
  sizes: PackSize[];
  /** Licensed seeds, fertilizers and pesticides carry these; others don't. */
  licenceNumber?: string;
  approvalState?: 'AP' | 'TG';
  details: [string, string][];
  howToUse?: string;
}

export const PRODUCTS: MartProduct[] = [
  {
    id: 1, category: 'seeds', name: 'BPT 5204 Paddy Seed', brand: 'Sri Lakshmi Seeds', icon: Sprout, tint: 'leaf',
    deliveredBy: 'annadata', crop: 'Paddy',
    sizes: [
      { label: '5 kg', price: 520, mrp: 620, stock: 120 },
      { label: '25 kg', price: 2299, mrp: 2800, stock: 40 },
      { label: '50 kg', price: 4399, mrp: 5400, stock: 0 },
    ],
    licenceNumber: 'SL/AP/2291', approvalState: 'AP',
    details: [['Variety', 'BPT 5204 (Samba Mahsuri)'], ['Crop', 'Paddy'], ['Germination', '85% minimum'], ['Lot number', 'L-24-0917'], ['Season', 'Kharif, Rabi'], ['Maturity', '150 days']],
    howToUse: 'Treat the seed before sowing. About 10 kg per acre for transplanting.',
  },
  {
    id: 2, category: 'fertilizers', name: 'DAP 18:46:0', brand: 'Coromandel', icon: Package, tint: 'sun',
    deliveredBy: 'annadata', crop: 'Paddy',
    sizes: [{ label: '50 kg bag', price: 1350, mrp: 1350, stock: 300 }],
    licenceNumber: 'FCO/TG/7741', approvalState: 'AP',
    details: [['Grade', 'NPK 18:46:0'], ['Type', 'Complex fertilizer'], ['Use', 'Basal dose at sowing'], ['Dose', '50 kg per acre (typical)']],
    howToUse: 'Apply as a basal dose at sowing or transplanting, then mix into the soil.',
  },
  {
    id: 3, category: 'pesticides', name: 'Imidacloprid 17.8% SL', brand: 'Bayer', icon: Bug, tint: 'clay',
    deliveredBy: 'vendor', seller: 'Sri Lakshmi Agro', crop: 'Cotton',
    sizes: [
      { label: '100 ml', price: 285, mrp: 330, stock: 4 },
      { label: '250 ml', price: 640, mrp: 760, stock: 22 },
    ],
    licenceNumber: 'CIB&RC 1129/2019', approvalState: 'AP',
    details: [['Technical name', 'Imidacloprid'], ['Formulation', '17.8% SL'], ['Target pests', 'Sucking pests, aphids, jassids'], ['Dose', '0.5 ml per litre of water'], ['Safety', 'Wear gloves and a mask. Keep away from children']],
    howToUse: 'Mix 0.5 ml in one litre of water and spray in the evening. Follow the label.',
  },
  {
    id: 4, category: 'pesticides', name: 'Neem Oil 1500 ppm', brand: 'Green Agro', icon: Leaf, tint: 'leaf',
    deliveredBy: 'vendor', seller: 'Green Agro Bio', crop: 'Chilli', organic: true,
    sizes: [
      { label: '500 ml', price: 240, mrp: 300, stock: 60 },
      { label: '1 L', price: 430, mrp: 540, stock: 35 },
    ],
    details: [['Product type', 'Neem-based bio-pesticide'], ['Ingredients', 'Azadirachtin 1500 ppm'], ['Target pests', 'Aphids, whitefly, mites'], ['Maker', 'Green Agro Bio'], ['Shelf life', '2 years']],
    howToUse: '3 ml per litre of water. Spray in the evening.',
  },
  {
    id: 5, category: 'tools', name: 'Battery Sprayer 16 L', brand: 'Neptune', icon: Wrench, tint: 'sky',
    deliveredBy: 'annadata', crop: 'Any',
    sizes: [{ label: '16 L', price: 3499, mrp: 4200, stock: 18 }],
    details: [['Capacity', '16 litres'], ['Power', '12V 8Ah battery'], ['Warranty', '1 year']],
  },
  {
    id: 6, category: 'irrigation', name: 'Drip Lateral Pipe 16 mm', brand: 'Jain', icon: Droplets, tint: 'water',
    deliveredBy: 'vendor', seller: 'Krishna Irrigation', crop: 'Any',
    sizes: [{ label: '100 m roll', price: 1450, mrp: 1700, stock: 25 }],
    details: [['Diameter', '16 mm'], ['Dripper spacing', '40 cm'], ['Length', '100 m']],
  },
  {
    id: 7, category: 'seeds', name: 'Hybrid Cotton Seed', brand: 'Mahyco', icon: Sprout, tint: 'leaf',
    deliveredBy: 'annadata', crop: 'Cotton',
    sizes: [{ label: '475 g', price: 864, mrp: 864, stock: 90 }],
    licenceNumber: 'SL/TG/1180', approvalState: 'TG',
    details: [['Variety', 'Bt hybrid'], ['Crop', 'Cotton'], ['Season', 'Kharif'], ['Spacing', '90 x 60 cm']],
  },
  {
    id: 8, category: 'fertilizers', name: 'Vermicompost', brand: 'Green Agro', icon: Package, tint: 'stone',
    deliveredBy: 'vendor', seller: 'Green Agro Bio', crop: 'Any', organic: true,
    sizes: [{ label: '5 kg', price: 120, mrp: 150, stock: 80 }],
    details: [['Product type', 'Vermicompost'], ['Composition', 'N 1.5% P 1% K 1%'], ['Shelf life', '1 year']],
    howToUse: '2 kg per plant bed, mixed into the topsoil.',
  },
];

export const productById = (id: number) => PRODUCTS.find((p) => p.id === id)!;
export const discountPercent = (s: PackSize) => (s.mrp > s.price ? Math.round(((s.mrp - s.price) * 100) / s.mrp) : 0);
export const cheapestInStock = (p: MartProduct) =>
  [...p.sizes].filter((s) => s.stock > 0).sort((a, b) => a.price - b.price)[0] ?? p.sizes[0];
export const firstInStockIndex = (p: MartProduct) => Math.max(0, p.sizes.findIndex((s) => s.stock > 0));
export const rupees = (n: number) => '₹' + n.toLocaleString('en-IN');

export type MartFilter = 'all' | 'Paddy' | 'Cotton' | 'under500' | 'inStock' | 'annadata';

export function productsFor(category: CategoryId, filter: MartFilter): MartProduct[] {
  let items = category === 'all' ? PRODUCTS : PRODUCTS.filter((p) => (category === 'organic' ? p.organic : p.category === category));
  if (filter === 'Paddy' || filter === 'Cotton') items = items.filter((p) => p.crop === filter);
  if (filter === 'under500') items = items.filter((p) => cheapestInStock(p).price < 500);
  if (filter === 'inStock') items = items.filter((p) => p.sizes.some((s) => s.stock > 0));
  if (filter === 'annadata') items = items.filter((p) => p.deliveredBy === 'annadata');
  return items;
}

export interface SampleOrder {
  id: string;
  placed: string;
  status: string;
  step: 0 | 1 | 2 | 3;
  active: boolean;
  lines: string[];
  total: number;
}

export const SAMPLE_ORDERS: SampleOrder[] = [
  { id: 'AG-24-10482', placed: '6 Dec', status: 'Order placed · arriving Sat, 7 Dec', step: 0, active: true, lines: ['DAP 18:46:0 · 50 kg × 1', 'Imidacloprid 17.8% SL · 100 ml × 1'], total: 1635 },
  { id: 'AG-24-10377', placed: '3 Dec', status: 'Shipped by Green Agro Bio · arriving Mon', step: 2, active: true, lines: ['Neem Oil 1500 ppm · 1 L × 2'], total: 860 },
  { id: 'AG-24-09980', placed: '18 Nov', status: 'Delivered on 21 Nov', step: 3, active: false, lines: ['BPT 5204 Paddy Seed · 25 kg × 1'], total: 2299 },
];
