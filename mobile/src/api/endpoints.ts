import { api, streamApi } from './client';
import { AI_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './config';
import { clearTokens, getRefreshToken, saveTokens } from './tokens';
import type {
  AdOut,
  AdPageOut,
  AskOut,
  CropGuideOut,
  CropRecordFields,
  CropRecordKind,
  CropRecordOut,
  DiagnosisOut,
  Farmer,
  FarmAdviceOut,
  FarmerUpdate,
  FieldIn,
  FieldOut,
  ForecastOut,
  HomeOut,
  ListingIn,
  ListingOut,
  LoginOut,
  MarketPricesOut,
  MartAddress,
  MartCartOut,
  DiagnosisProductsOut,
  MartHomeOut,
  MartOrderOut,
  MartProductOut,
  MartSort,
  OtpRequestOut,
  PassportOut,
  PlaceOut,
  PostCardOut,
  PostKind,
  PostOut,
  RecordKind,
  RuleProductOut,
  SchemeDetail,
  SchemeSummary,
  SeasonOut,
  ShopPurchaseOut,
} from './types';

// ---- Auth (docs/api/auth.md) ----

export function requestOtp(phone: string) {
  return api<OtpRequestOut>('/auth/otp/request', { method: 'POST', body: { phone }, auth: false });
}

export async function verifyOtp(phone: string, code: string): Promise<LoginOut> {
  const login = await api<LoginOut>('/auth/otp/verify', { method: 'POST', body: { phone, code }, auth: false });
  await saveTokens(login);
  return login;
}

/** Which login the server offers: password (demo, no SMS yet) or the SMS code. See api/authMethods.ts. */
export const getAuthMethods = () =>
  api<{ password: boolean; otp: boolean; name?: boolean }>('/auth/methods', { auth: false, timeoutMs: 8_000 });

/**
 * Password login (demo servers). `login` is a name (accounts made with name + password) or a mobile number; a
 * valid number also goes as `phone`, which older servers expect. Tokens are saved like after the SMS code.
 */
export async function passwordLogin(login: string, password: string, phone?: string | null): Promise<LoginOut> {
  const body = phone ? { phone, login, password } : { login, password };
  const res = await api<LoginOut>('/auth/password/login', { method: 'POST', body, auth: false });
  await saveTokens(res);
  return res;
}

/**
 * A new farmer account with a password (demo servers). With `phone`: 409 phone_registered means that number should
 * log in. Without (testing): the name is the login; 409 name_taken means pick another name.
 */
export async function passwordRegister(body: {
  phone?: string;
  password: string;
  name?: string;
  preferred_language?: 'te' | 'en';
}): Promise<LoginOut> {
  const login = await api<LoginOut>('/auth/password/register', { method: 'POST', body, auth: false });
  await saveTokens(login);
  return login;
}

/** Closed beta: account without phone verification (only if the server has GUEST_LOGIN_ENABLED). */
export async function guestLogin(language: 'en' | 'te'): Promise<LoginOut> {
  const login = await api<LoginOut>('/auth/guest', { method: 'POST', body: { language }, auth: false });
  await saveTokens(login);
  return login;
}

export async function logout(): Promise<void> {
  const refresh_token = await getRefreshToken();
  if (refresh_token) {
    await api<void>('/auth/logout', { method: 'POST', body: { refresh_token }, auth: false }).catch(() => undefined);
  }
  await clearTokens();
}

// ---- Farmer & fields (docs/api/farmers.md, fields.md) ----

export const getMe = () => api<Farmer>('/farmers/me');
/** "Yes, this is me": the farmer accepts the profile an admin imported for their phone. */
export const confirmMe = () => api<Farmer>('/farmers/me/confirm', { method: 'POST' });

/**
 * "No, not me": the imported profile is set aside for the admins and a new, empty farmer is made on this phone.
 * The old tokens stop working, so the new ones replace them.
 */
export async function notMe(): Promise<LoginOut> {
  const login = await api<LoginOut>('/farmers/me/not-me', { method: 'POST' });
  await saveTokens(login);
  return login;
}
export const updateMe = (patch: FarmerUpdate) => api<Farmer>('/farmers/me', { method: 'PATCH', body: patch });
export const getFields = () => api<FieldOut[]>('/fields');
export const createField = (field: FieldIn) => api<FieldOut>('/fields', { method: 'POST', body: field });
export const updateField = (id: number, patch: Partial<FieldIn>) =>
  api<FieldOut>(`/fields/${id}`, { method: 'PATCH', body: patch });
export const deleteField = (id: number) => api<void>(`/fields/${id}`, { method: 'DELETE' });

// ---- Weather (docs/api/weather.md) ----

export interface WeatherLocationParams {
  lat?: number;
  lng?: number;
  fieldId?: number;
}

function locationQuery({ lat, lng, fieldId }: WeatherLocationParams): string {
  const params = new URLSearchParams();
  if (lat !== undefined && lng !== undefined) {
    params.set('lat', String(lat));
    params.set('lng', String(lng));
  } else if (fieldId !== undefined) {
    params.set('field_id', String(fieldId));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const getWeatherForecast = (loc: WeatherLocationParams = {}) =>
  api<ForecastOut>(`/weather/forecast${locationQuery(loc)}`);

// ---- Market prices (docs/api/market-prices.md) ----

export interface MarketPricesParams {
  crop?: string;
  category?: string;
  state?: 'AP' | 'TG';
  district?: string;
  limit?: number;
}

export function getMarketPrices(params: MarketPricesParams = {}) {
  const qs = new URLSearchParams();
  if (params.crop) qs.set('crop', params.crop);
  if (params.category) qs.set('category', params.category);
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  return api<MarketPricesOut>(`/market/prices${suffix}`);
}

// ---- Government schemes (docs/api/schemes.md) ----

export interface SchemesParams {
  authority?: 'central' | 'state';
  state?: 'AP' | 'TG';
  category?: string;
  q?: string;
}

export function getSchemes(params: SchemesParams = {}) {
  const qs = new URLSearchParams();
  if (params.authority) qs.set('authority', params.authority);
  if (params.state) qs.set('state', params.state);
  if (params.category) qs.set('category', params.category);
  if (params.q) qs.set('q', params.q);
  const suffix = qs.toString() ? `?${qs}` : '';
  return api<SchemeSummary[]>(`/schemes${suffix}`);
}

export const getScheme = (slug: string) => api<SchemeDetail>(`/schemes/${slug}`);

// ---- Home dashboard (docs/api/advisory.md) ----

export const getHome = () => api<HomeOut>('/home');

// ---- Banner ads: vendors' listings in the farmer's district ----

export const getAds = (state: 'AP' | 'TG', district: string) =>
  api<AdOut[]>(`/ads?${new URLSearchParams({ state, district })}`);

/** A tapped ad's page: the product in full and the seller's contact details (404 once the ad has ended). */
export const getAdPage = (id: string) => api<AdPageOut>(`/ads/${encodeURIComponent(id)}`);

// ---- News and success stories (docs/api/posts.md) ----

/** Newest first: those for the district and those for every district. No login needed. */
export const getPosts = (kind: PostKind, state: 'AP' | 'TG', district: string, limit = 20) =>
  api<PostCardOut[]>(`/posts?${new URLSearchParams({ kind, state, district, limit: String(limit) })}`, { auth: false });
/** One post in full (404 once it's taken down or past its last day). */
export const getPost = (id: string) => api<PostOut>(`/posts/${encodeURIComponent(id)}`, { auth: false });

// ---- Mandals and villages (Local Government Directory) ----

/** Empty for a district too new to be in the directory yet. */
export const getMandals = (state: 'AP' | 'TG', district: string) =>
  api<PlaceOut[]>(`/places/mandals?${new URLSearchParams({ state, district })}`, { auth: false });
export const getVillages = (mandal: number) => api<PlaceOut[]>(`/places/villages?mandal=${mandal}`, { auth: false });

// ---- Crop diagnosis (docs/api/diagnosis.md) ----

export function createDiagnosis(
  photo: { uri: string },
  opts: { cropCode?: string; notes?: string; fieldId?: number } = {},
) {
  const form = new FormData();
  // React Native's FormData takes {uri, name, type} for files; the server sniffs the real type from the bytes.
  form.append('image', { uri: photo.uri, name: 'crop.jpg', type: 'image/jpeg' } as unknown as Blob);
  if (opts.cropCode) form.append('crop_code', opts.cropCode);
  if (opts.fieldId !== undefined) form.append('field_id', String(opts.fieldId));
  if (opts.notes?.trim()) form.append('notes', opts.notes.trim().slice(0, 500));
  return api<DiagnosisOut>('/diagnoses', { method: 'POST', body: form, timeoutMs: AI_TIMEOUT_MS });
}

// ---- Crop history (docs/api/crop-history.md) ----

const photoPart = (uri: string, i: number) =>
  ({ uri, name: `photo${i}.jpg`, type: 'image/jpeg' }) as unknown as Blob;

export const getCropHistory = (kind?: CropRecordKind) =>
  api<CropRecordOut[]>(`/crop-history${kind ? `?kind=${kind}` : ''}`);
export const getCropRecord = (id: number) => api<CropRecordOut>(`/crop-history/${id}`);
export const getShopPurchases = () => api<ShopPurchaseOut[]>('/crop-history/shop-purchases');

export function createCropRecord(
  kind: CropRecordKind,
  fields: CropRecordFields & { crop_code?: string; order_item_id?: number; client_id?: string },
  photoUris: string[] = [],
) {
  const form = new FormData();
  form.append('kind', kind);
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') form.append(key, String(value).trim());
  }
  photoUris.forEach((uri, i) => form.append('photos', photoPart(uri, i)));
  return api<CropRecordOut>('/crop-history', { method: 'POST', body: form, timeoutMs: UPLOAD_TIMEOUT_MS });
}

export const updateCropRecord = (id: number, patch: CropRecordFields) =>
  api<CropRecordOut>(`/crop-history/${id}`, { method: 'PATCH', body: patch });
export const deleteCropRecord = (id: number) => api<void>(`/crop-history/${id}`, { method: 'DELETE' });

export function addCropRecordPhoto(id: number, uri: string) {
  const form = new FormData();
  form.append('photo', photoPart(uri, 0));
  return api<CropRecordOut>(`/crop-history/${id}/photos`, { method: 'POST', body: form, timeoutMs: UPLOAD_TIMEOUT_MS });
}
export const deleteCropPhoto = (photoId: number) => api<void>(`/crop-history/photos/${photoId}`, { method: 'DELETE' });

/** A new entry with its first photo; with no name the server's AI names it. `clientId` makes a retried upload safe. */
export function snapCropPhoto(p: {
  uri: string;
  clientId: string;
  takenOn: string;
  fieldId?: number;
  cropCode?: string;
  kind?: RecordKind;
  name?: string;
  notes?: string;
  /** Rule-book product picked from /rules/products (pesticide / fertiliser). */
  productId?: number;
  quantity?: string;
  unit?: string;
}) {
  const form = new FormData();
  form.append('photo', photoPart(p.uri, 0));
  form.append('client_id', p.clientId);
  form.append('taken_on', p.takenOn);
  if (p.fieldId !== undefined) form.append('field_id', String(p.fieldId));
  if (p.cropCode) form.append('crop_code', p.cropCode);
  if (p.kind) form.append('kind', p.kind);
  if (p.name?.trim()) form.append('name', p.name.trim());
  if (p.notes?.trim()) form.append('notes', p.notes.trim());
  if (p.productId !== undefined) form.append('product_id', String(p.productId));
  if (p.quantity?.trim()) form.append('quantity', p.quantity.trim());
  if (p.quantity?.trim() && p.unit) form.append('unit', p.unit);
  return api<CropRecordOut>('/crop-history/snap', { method: 'POST', body: form, timeoutMs: AI_TIMEOUT_MS });
}

/** A spoken note about an entry → text added to its notes. */
export function addCropVoiceNote(id: number, recordingUri: string) {
  const form = new FormData();
  form.append('audio', { uri: recordingUri, name: 'note.m4a', type: 'audio/mp4' } as unknown as Blob);
  return api<CropRecordOut>(`/crop-history/${id}/voice`, { method: 'POST', body: form, timeoutMs: AI_TIMEOUT_MS });
}

// ---- Crop Passport: rule book, advice, seasons, selling (docs/api/crop-passport.md) ----

/** Products to pick when logging a spray or fertiliser; with `crop`, the ones approved on it come first. */
export function getRuleProducts(params: { crop?: string; kind?: 'pesticide' | 'fertilizer'; q?: string; limit?: number }) {
  const qs = new URLSearchParams();
  if (params.crop) qs.set('crop', params.crop);
  if (params.kind) qs.set('kind', params.kind);
  if (params.q) qs.set('q', params.q);
  if (params.limit) qs.set('limit', String(params.limit));
  return api<RuleProductOut[]>(`/rules/products?${qs}`);
}

export const getFarmAdvice = () => api<FarmAdviceOut>('/farm/advice');
/** Each growing crop's steps from sowing to harvest (docs/api/crop-passport.md). */
export const getCropGuide = () => api<CropGuideOut[]>('/farm/guide');

export const getSeasons = () => api<SeasonOut[]>('/seasons');
export const getSeason = (planId: number) => api<PassportOut>(`/seasons/${planId}`);
export const shareSeason = (planId: number) => api<{ share_url: string }>(`/seasons/${planId}/share`, { method: 'POST' });
export const unshareSeason = (planId: number) => api<void>(`/seasons/${planId}/share`, { method: 'DELETE' });
export const finishSeason = (planId: number) => api<PassportOut>(`/seasons/${planId}/finish`, { method: 'POST' });

export const createListing = (body: ListingIn) => api<ListingOut>('/produce/listings', { method: 'POST', body });
export const getListings = () => api<ListingOut[]>('/produce/listings');
export const closeListing = (publicId: string) =>
  api<ListingOut>(`/produce/listings/${encodeURIComponent(publicId)}/close`, { method: 'POST' });
export const acceptOffer = (publicId: string) =>
  api<ListingOut>(`/produce/offers/${encodeURIComponent(publicId)}/accept`, { method: 'POST' });
export const declineOffer = (publicId: string) =>
  api<ListingOut>(`/produce/offers/${encodeURIComponent(publicId)}/decline`, { method: 'POST' });

// ---- AI assistant (docs/api/assistant.md) ----

/** Spoken question: the AI hears the recording; `message.content` is what it heard, `reply` the answer. */
export function askAssistantVoice(recordingUri: string, threadId?: number, fieldId?: number) {
  const form = new FormData();
  form.append('audio', { uri: recordingUri, name: 'question.m4a', type: 'audio/mp4' } as unknown as Blob);
  if (threadId) form.append('thread_id', String(threadId));
  else if (fieldId !== undefined) form.append('field_id', String(fieldId));
  return api<AskOut>('/assistant/voice', { method: 'POST', body: form, timeoutMs: AI_TIMEOUT_MS });
}

/** One event of a live answer (backend services/ai/live_answer.py). */
export type LiveEvent =
  | { type: 'heard'; text: string }
  | { type: 'part'; text: string; audio_url: string | null }
  | ({ type: 'done' } & AskOut)
  | { type: 'error'; code: string; message: string };

/**
 * Ask and get the answer live: parts arrive one by one, each with its voice (`voice`: the server's natural voice;
 * otherwise audio_url is null and the phone speaks). A spoken question (`recordingUri`) first gets "heard".
 */
export function askAssistantLive(
  question: { text: string } | { recordingUri: string },
  opts: { threadId?: number; fieldId?: number; voice: boolean },
  onEvent: (event: LiveEvent) => void,
) {
  const { threadId, fieldId, voice } = opts;
  if ('text' in question) {
    return streamApi(
      `/assistant/messages/stream?voice=${voice}`,
      { message: question.text, thread_id: threadId ?? null, field_id: threadId ? null : (fieldId ?? null) },
      onEvent,
      AI_TIMEOUT_MS,
    );
  }
  const form = new FormData();
  form.append('audio', { uri: question.recordingUri, name: 'question.m4a', type: 'audio/mp4' } as unknown as Blob);
  if (threadId) form.append('thread_id', String(threadId));
  else if (fieldId !== undefined) form.append('field_id', String(fieldId));
  form.append('voice', String(voice));
  return streamApi('/assistant/voice/stream', form, onEvent, AI_TIMEOUT_MS);
}

export function askAssistant(message: string, threadId?: number, fieldId?: number) {
  return api<AskOut>('/assistant/messages', {
    method: 'POST',
    body: { message, thread_id: threadId ?? null, field_id: threadId ? null : (fieldId ?? null) },
    timeoutMs: AI_TIMEOUT_MS,
  });
}

// ---- AgriMart (backend/app/modules/mart; orders, payment and cancelling use the shop's /orders routes) ----

export function getMartProducts(
  params: { category?: string; crop?: string; q?: string; district?: string; sort?: MartSort; limit?: number } = {},
) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  return api<MartProductOut[]>(`/mart/products?${qs}`);
}
export const getDiagnosisProducts = (diagnosisId: number) => api<DiagnosisProductsOut>(`/mart/for-diagnosis/${diagnosisId}`);
/** Products an advice text names (an Ask answer, a crop guide step), for the crop, sold in the farmer's district. */
export const getAdviceProducts = (body: { text: string; crop?: string | null; topic?: string | null }) =>
  api<DiagnosisProductsOut>('/mart/for-text', { method: 'POST', body });
export const getMartHome = () => api<MartHomeOut>('/mart/home');
export const getMartProduct = (id: string) => api<MartProductOut>(`/mart/products/${encodeURIComponent(id)}`);
export const getMartCart = () => api<MartCartOut>('/mart/cart');
export const setMartCartItem = (variantId: string, quantity: number) =>
  api<MartCartOut>(`/mart/cart/items/${encodeURIComponent(variantId)}`, { method: 'PUT', body: { quantity } });
export const removeMartCartItem = (variantId: string) =>
  api<MartCartOut>(`/mart/cart/items/${encodeURIComponent(variantId)}`, { method: 'DELETE' });
export const placeMartOrder = (address: MartAddress, paymentMethod: 'online' | 'cod') =>
  api<MartOrderOut>('/mart/orders', { method: 'POST', body: { address, payment_method: paymentMethod } });
export const getMartOrders = () => api<MartOrderOut[]>('/orders');
export const cancelMartOrder = (id: number) => api<MartOrderOut>(`/orders/${id}/cancel`, { method: 'POST' });
/** Only exists while the server runs PAYMENT_PROVIDER=fake (development): marks the order paid. */
export const devCompleteMartPayment = (id: number) =>
  api<MartOrderOut>(`/orders/${id}/payment/dev-complete`, { method: 'POST' });
