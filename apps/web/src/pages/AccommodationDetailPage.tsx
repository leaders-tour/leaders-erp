import { returnToPage } from '../app/page-back';
import {EditActionLabel} from '../components/EditActionLabel';
import { AppSelect } from '../components/AppSelect';
import { Button, Card } from '@tour/ui';
import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  useAccommodation,
  useCreateAccommodationOption,
  useDeleteAccommodation,
  useDeleteAccommodationOption,
  useRemoveAccommodationOptionImage,
  useUpdateAccommodation,
  useUpdateAccommodationOption,
  useUploadAccommodationImages,
  useUploadAccommodationOptionImages,
  accommodationDisplayImageUrl,
  type AccommodationPriceCurrencyCode,
  type AccommodationLevel,
  type AccommodationOption,
  type PaymentMethod,
} from '../features/accommodation/hooks';

const LEVEL_LABEL: Record<AccommodationLevel, string> = {
  LV2: 'LV.2', LV3: 'LV.3', LV4: 'LV.4', LV5: 'LV.5',
};

const LEVEL_COLORS: Record<AccommodationLevel, string> = {
  LV2: 'bg-slate-100 text-slate-600',
  LV3: 'bg-sky-100 text-sky-700',
  LV4: 'bg-indigo-100 text-indigo-700',
  LV5: 'bg-violet-100 text-violet-700',
};

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  PER_PERSON: '인당',
  PER_ROOM: '객실당',
};

const PRICE_CURRENCY_LABEL: Record<AccommodationPriceCurrencyCode, string> = {
  MNT: '투그릭',
  USD: '달러',
};

const PRICE_CURRENCY_SYMBOL: Record<AccommodationPriceCurrencyCode, string> = {
  MNT: '₮',
  USD: '$',
};

const PRIORITY_COLORS: Record<string, string> = {
  '1순위': 'bg-emerald-100 text-emerald-700',
  '2순위': 'bg-amber-100 text-amber-700',
  '3순위': 'bg-orange-100 text-orange-700',
  '보류': 'bg-rose-100 text-rose-700',
};

const LEVEL_OPTIONS: { value: AccommodationLevel; label: string }[] = [
  { value: 'LV2', label: 'LV.2' },
  { value: 'LV3', label: 'LV.3' },
  { value: 'LV4', label: 'LV.4' },
  { value: 'LV5', label: 'LV.5' },
];

const REGIONS = ['고비사막', '중부', '홉스골', '울란바토르', '자브항', '울란곰'];

/** 빈 문자열 → null, 유효하지 않으면 ok: false */
function parseOptionalPriceInput(raw: string): { ok: true; value: number | null } | { ok: false } {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  const n = Number.parseInt(t, 10);
  if (!Number.isFinite(n) || n < 0) return { ok: false };
  return { ok: true, value: n };
}

function parseOptionalPositiveIntInput(raw: string): { ok: true; value: number | null } | { ok: false } {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false };
  const n = Number.parseInt(t, 10);
  if (!Number.isFinite(n) || n < 1) return { ok: false };
  return { ok: true, value: n };
}

function formatCapacity(capacity: number | null | undefined): string | null {
  return capacity != null ? `${capacity}인실` : null;
}

function formatAccommodationPrice(value: number, currencyCode: AccommodationPriceCurrencyCode): string {
  return `${PRICE_CURRENCY_SYMBOL[currencyCode]}${value.toLocaleString()}`;
}

function formatLowestOffSeasonPrices(options: AccommodationOption[]): string {
  const lowestByCurrency = new Map<AccommodationPriceCurrencyCode, number>();
  for (const option of options) {
    if (option.priceOffSeason == null) continue;
    const current = lowestByCurrency.get(option.priceCurrencyCode);
    if (current == null || option.priceOffSeason < current) {
      lowestByCurrency.set(option.priceCurrencyCode, option.priceOffSeason);
    }
  }

  const labels = (Object.keys(PRICE_CURRENCY_LABEL) as AccommodationPriceCurrencyCode[])
    .flatMap((currencyCode) => {
      const price = lowestByCurrency.get(currencyCode);
      return price == null ? [] : `${formatAccommodationPrice(price, currencyCode)}~`;
    });

  return labels.length > 0 ? labels.join(' / ') : '-';
}

/** 편집 중에는 입력 문자열을 파싱해 미리보기, 파싱 실패 시 서버 값 유지 */
function previewSeasonPrice(
  editing: boolean,
  raw: string,
  mergedCurrent: number | null,
  serverValue: number | null,
): number | null {
  if (!editing) return mergedCurrent;
  const p = parseOptionalPriceInput(raw);
  return p.ok ? p.value : serverValue;
}

function OptionCard({
  opt,
  accommodationId,
  onDeleted,
  compact = false,
}: {
  opt: AccommodationOption;
  accommodationId: string;
  onDeleted: () => void;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<AccommodationOption>>({});
  const [priceOffSeasonStr, setPriceOffSeasonStr] = useState('');
  const [pricePeakSeasonStr, setPricePeakSeasonStr] = useState('');
  const [capacityStr, setCapacityStr] = useState('');
  const { updateOption, loading: saving } = useUpdateAccommodationOption();
  const { deleteOption, loading: deleting } = useDeleteAccommodationOption();
  const { uploadImages, loading: uploading } = useUploadAccommodationOptionImages();
  const { removeImage, loading: removing } = useRemoveAccommodationOptionImage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const current = { ...opt, ...draft };
  const displayPriceOffSeason = previewSeasonPrice(editing, priceOffSeasonStr, current.priceOffSeason, opt.priceOffSeason);
  const displayPricePeakSeason = previewSeasonPrice(editing, pricePeakSeasonStr, current.pricePeakSeason, opt.pricePeakSeason);
  const displayPaymentMethod =
    editing && draft.paymentMethod !== undefined ? draft.paymentMethod : current.paymentMethod;
  const displayPriceCurrencyCode =
    editing && draft.priceCurrencyCode !== undefined ? draft.priceCurrencyCode : current.priceCurrencyCode;
  const displayLevel = editing && draft.level !== undefined ? draft.level : current.level;
  const displayCapacity = formatCapacity(current.capacity);

  async function handleSave() {
    const offParsed = parseOptionalPriceInput(priceOffSeasonStr);
    const peakParsed = parseOptionalPriceInput(pricePeakSeasonStr);
    if (!offParsed.ok || !peakParsed.ok) {
      window.alert('가격은 비워두거나 0 이상의 정수로 입력해 주세요.');
      return;
    }

    const capacityParsed = parseOptionalPositiveIntInput(capacityStr);
    if (!capacityParsed.ok) {
      window.alert('몇인실은 비워두거나 1 이상의 정수로 입력해 주세요.');
      return;
    }

    const priceOffSeason = offParsed.value;
    const pricePeakSeason = peakParsed.value;

    const roomType = (draft.roomType !== undefined ? draft.roomType : opt.roomType).trim();
    if (!roomType) {
      window.alert('객실 유형을 입력해 주세요.');
      return;
    }

    const capacity = capacityParsed.value;
    const level = draft.level !== undefined ? draft.level : opt.level;
    const effectiveMealIncluded = draft.mealIncluded !== undefined ? draft.mealIncluded : opt.mealIncluded;

    const unchanged =
      roomType === opt.roomType &&
      level === opt.level &&
      capacity === opt.capacity &&
      priceOffSeason === opt.priceOffSeason &&
      pricePeakSeason === opt.pricePeakSeason &&
      displayPriceCurrencyCode === opt.priceCurrencyCode &&
      effectiveMealIncluded === opt.mealIncluded &&
      (draft.note === undefined || draft.note === opt.note) &&
      (draft.paymentMethod === undefined || draft.paymentMethod === opt.paymentMethod);

    if (unchanged) {
      setEditing(false);
      setDraft({});
      setPriceOffSeasonStr('');
      setPricePeakSeasonStr('');
      setCapacityStr('');
      return;
    }

    await updateOption(opt.id, accommodationId, {
      roomType,
      level,
      capacity,
      priceOffSeason,
      pricePeakSeason,
      priceCurrencyCode: displayPriceCurrencyCode,
      mealIncluded: effectiveMealIncluded,
      ...(draft.note !== undefined ? { note: draft.note } : {}),
      ...(draft.paymentMethod !== undefined ? { paymentMethod: draft.paymentMethod } : {}),
    });
    setEditing(false);
    setDraft({});
    setPriceOffSeasonStr('');
    setPricePeakSeasonStr('');
    setCapacityStr('');
  }

  async function handleDelete() {
    if (!window.confirm('정말 이 옵션을 삭제할까요?')) return;
    await deleteOption(opt.id, accommodationId);
    onDeleted();
  }

  async function handleImageUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    await uploadImages(opt.id, accommodationId, Array.from(files));
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleRemoveImage(imageUrl: string) {
    if (!window.confirm('이 이미지를 삭제할까요?')) return;
    await removeImage(opt.id, accommodationId, imageUrl);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* 이미지 슬라이더 */}
      {opt.imageUrls.length > 0 && (!compact || expanded || editing) && (
        <div className="flex gap-2 overflow-x-auto p-2">
          {opt.imageUrls.map((url, i) => (
            <div key={i} className="relative shrink-0 group">
              <a href={url} target="_blank" rel="noreferrer">
                <img
                  src={url}
                  alt={`${opt.roomType} ${i + 1}`}
                  className="h-32 w-48 rounded-lg object-cover transition hover:opacity-90"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              </a>
              {editing && (
                <button
                  type="button"
                  onClick={() => handleRemoveImage(url)}
                  disabled={removing}
                  className="absolute -right-1 -top-1 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white text-xs hover:bg-rose-700"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="border-t border-slate-100 px-4 pt-3 pb-1">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-slate-500">이미지 추가 (jpg/png/webp, 최대 25MB)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading}
              onChange={(e) => handleImageUpload(e.target.files)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            {uploading && <span className="text-slate-500">업로드 중...</span>}
          </label>
        </div>
      )}

      <div className={compact ? "room-rate-row" : "p-4"}>
        <div className="room-heading flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-slate-900">{current.roomType}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL_COLORS[displayLevel]}`}>
              {LEVEL_LABEL[displayLevel]}
            </span>
            {displayCapacity && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                {displayCapacity}
              </span>
            )}
            {current.mealIncluded && (
              <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                식사 포함
              </span>
            )}
          </div>
          <div className="room-actions flex gap-1">
            <button
              className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? '접기' : '상세'}
            </button>
            {editing ? (
              <>
                <button
                  className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                  onClick={() => {
                    setEditing(false);
                    setDraft({});
                    setPriceOffSeasonStr('');
                    setPricePeakSeasonStr('');
                    setCapacityStr('');
                  }}
                >
                  취소
                </button>
                <button className="rounded-lg bg-indigo-600 px-2 py-1 text-xs text-white hover:bg-indigo-700" onClick={handleSave} disabled={saving}>저장</button>
              </>
            ) : (
              <>
                <button
                  className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                  onClick={() => {
                    setDraft({ roomType: opt.roomType, level: opt.level, capacity: opt.capacity, priceCurrencyCode: opt.priceCurrencyCode });
                    setPriceOffSeasonStr(opt.priceOffSeason != null ? String(opt.priceOffSeason) : '');
                    setPricePeakSeasonStr(opt.pricePeakSeason != null ? String(opt.pricePeakSeason) : '');
                    setCapacityStr(opt.capacity != null ? String(opt.capacity) : '');
                    setEditing(true);
                  }}
                >
                  <EditActionLabel>편집</EditActionLabel>
                </button>
                <button
                  className="rounded-lg px-2 py-1 text-xs text-rose-500 hover:bg-rose-50"
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  삭제
                </button>
              </>
            )}
          </div>
        </div>

        {/* 가격 */}
        <div className="room-prices mt-2 flex flex-wrap gap-3 text-sm">
          {(compact || displayPriceOffSeason != null) && (
            <span className="text-slate-700">
              비수기 <strong className="text-slate-900">{displayPriceOffSeason == null ? '미등록' : formatAccommodationPrice(displayPriceOffSeason, displayPriceCurrencyCode)}</strong>
              {!compact && displayPaymentMethod && (
                <span className="text-slate-400 ml-1">/{PAYMENT_LABEL[displayPaymentMethod]}</span>
              )}
            </span>
          )}
          {(compact || displayPricePeakSeason != null) && (
            <span className="text-slate-700">
              성수기 <strong className="text-slate-900">{displayPricePeakSeason == null ? '미등록' : formatAccommodationPrice(displayPricePeakSeason, displayPriceCurrencyCode)}</strong>
            </span>
          )}
          {compact && <small>{displayPaymentMethod ? PAYMENT_LABEL[displayPaymentMethod] : '단위 미등록'}</small>}
        </div>

        {/* 상세 정보 */}
        {(expanded || editing) && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            {editing ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-500">객실 유형 *</span>
                  <input
                    type="text"
                    value={current.roomType}
                    onChange={(e) => setDraft((p) => ({ ...p, roomType: e.target.value }))}
                    placeholder="예: 2인실 게르"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-500">몇인실</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={capacityStr}
                    onChange={(e) => {
                      setCapacityStr(e.target.value);
                      const parsed = parseOptionalPositiveIntInput(e.target.value);
                      if (parsed.ok) setDraft((p) => ({ ...p, capacity: parsed.value }));
                    }}
                    placeholder="예: 2"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-500">객실 등급</span>
                  <AppSelect
                    value={displayLevel}
                    onChange={(e) => setDraft((p) => ({ ...p, level: e.target.value as AccommodationLevel }))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none md:max-w-xs"
                  >
                    {LEVEL_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </AppSelect>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-500">가격 통화</span>
                  <AppSelect
                    value={displayPriceCurrencyCode}
                    onChange={(e) => setDraft((p) => ({ ...p, priceCurrencyCode: e.target.value as AccommodationPriceCurrencyCode }))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none md:max-w-xs"
                  >
                    <option value="MNT">{PRICE_CURRENCY_LABEL.MNT} (₮)</option>
                    <option value="USD">{PRICE_CURRENCY_LABEL.USD} ($)</option>
                  </AppSelect>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-slate-500">비수기 가격 ({PRICE_CURRENCY_SYMBOL[displayPriceCurrencyCode]})</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={priceOffSeasonStr}
                    onChange={(e) => setPriceOffSeasonStr(e.target.value)}
                    placeholder="0"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-slate-500">성수기 가격 ({PRICE_CURRENCY_SYMBOL[displayPriceCurrencyCode]})</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pricePeakSeasonStr}
                    onChange={(e) => setPricePeakSeasonStr(e.target.value)}
                    placeholder="0"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-500">결제 기준</span>
                  <AppSelect
                    value={draft.paymentMethod !== undefined ? (draft.paymentMethod ?? '') : (opt.paymentMethod ?? '')}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDraft((p) => ({
                        ...p,
                        paymentMethod: v === '' ? null : (v as PaymentMethod),
                      }));
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none md:max-w-xs"
                  >
                    <option value="">미설정</option>
                    <option value="PER_PERSON">{PAYMENT_LABEL.PER_PERSON}</option>
                    <option value="PER_ROOM">{PAYMENT_LABEL.PER_ROOM}</option>
                  </AppSelect>
                </label>
                <label className="flex items-center gap-2 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={current.mealIncluded}
                    onChange={(e) => setDraft((p) => ({ ...p, mealIncluded: e.target.checked }))}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  <span className="text-sm text-slate-700">식사 포함</span>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs text-slate-500">특이사항</span>
                  <textarea
                    value={current.note ?? ''}
                    onChange={(e) => setDraft((p) => ({ ...p, note: e.target.value || null }))}
                    rows={3}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                  />
                </label>
              </div>
            ) : (
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {current.googleMapsUrl && (
                  <div>
                    <dt className="text-slate-400 text-xs">위치</dt>
                    <dd><a href={current.googleMapsUrl} target="_blank" rel="noreferrer" className="text-indigo-600 text-xs hover:underline">Google Maps</a></dd>
                  </div>
                )}
                {current.mealCostPerServing != null && <div><dt className="text-slate-400 text-xs">끼니당</dt><dd className="text-slate-800">{formatAccommodationPrice(current.mealCostPerServing, current.priceCurrencyCode)}</dd></div>}
                {current.note && <div className="sm:col-span-2"><dt className="text-slate-400 text-xs">특이사항</dt><dd className="text-slate-700 whitespace-pre-wrap">{current.note}</dd></div>}
              </dl>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AddOptionModal({
  open,
  accommodationId,
  onClose,
}: {
  open: boolean;
  accommodationId: string;
  onClose: () => void;
}) {
  const { createOption, loading } = useCreateAccommodationOption();
  const [form, setForm] = useState<{
    roomType: string;
    level: AccommodationLevel;
    priceOffSeason: string;
    pricePeakSeason: string;
    priceCurrencyCode: AccommodationPriceCurrencyCode;
    capacity: string;
    mealIncluded: boolean;
    note: string;
  }>({
    roomType: '',
    level: 'LV3',
    priceOffSeason: '',
    pricePeakSeason: '',
    priceCurrencyCode: 'MNT',
    capacity: '',
    mealIncluded: false,
    note: '',
  });
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async () => {
    if (!form.roomType.trim()) {
      setError('객실 유형을 입력해 주세요.');
      return;
    }
    const capacityParsed = parseOptionalPositiveIntInput(form.capacity);
    if (!capacityParsed.ok) {
      setError('몇인실은 비워두거나 1 이상의 정수로 입력해 주세요.');
      return;
    }
    setError(null);
    try {
      await createOption({
        accommodationId,
        roomType: form.roomType.trim(),
        level: form.level,
        priceOffSeason: form.priceOffSeason ? parseInt(form.priceOffSeason, 10) : null,
        pricePeakSeason: form.pricePeakSeason ? parseInt(form.pricePeakSeason, 10) : null,
        priceCurrencyCode: form.priceCurrencyCode,
        capacity: capacityParsed.value,
        mealIncluded: form.mealIncluded,
        note: form.note || null,
      });
      onClose();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <Card className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
        <h3 className="text-lg font-semibold text-slate-900">객실 옵션 추가</h3>
        <p className="mt-1 text-sm text-slate-500">새 객실 옵션을 추가합니다.</p>

        {error && (
          <div className="mt-3 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-600">{error}</div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-500">객실 유형 *</span>
            <input
              type="text"
              value={form.roomType}
              onChange={(e) => setForm((p) => ({ ...p, roomType: e.target.value }))}
              placeholder="예: 2인실 게르"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500">등급</span>
            <AppSelect
              value={form.level}
              onChange={(e) => setForm((p) => ({ ...p, level: e.target.value as AccommodationLevel }))}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            >
              {LEVEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </AppSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500">몇인실</span>
            <input
              type="number"
              min={1}
              step={1}
              value={form.capacity}
              onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
              placeholder="예: 2"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-500">가격 통화</span>
            <AppSelect
              value={form.priceCurrencyCode}
              onChange={(e) => setForm((p) => ({ ...p, priceCurrencyCode: e.target.value as AccommodationPriceCurrencyCode }))}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none md:max-w-xs"
            >
              <option value="MNT">{PRICE_CURRENCY_LABEL.MNT} (₮)</option>
              <option value="USD">{PRICE_CURRENCY_LABEL.USD} ($)</option>
            </AppSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500">비수기 가격 ({PRICE_CURRENCY_SYMBOL[form.priceCurrencyCode]})</span>
            <input
              type="number"
              value={form.priceOffSeason}
              onChange={(e) => setForm((p) => ({ ...p, priceOffSeason: e.target.value }))}
              placeholder="0"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500">성수기 가격 ({PRICE_CURRENCY_SYMBOL[form.priceCurrencyCode]})</span>
            <input
              type="number"
              value={form.pricePeakSeason}
              onChange={(e) => setForm((p) => ({ ...p, pricePeakSeason: e.target.value }))}
              placeholder="0"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input
              type="checkbox"
              checked={form.mealIncluded}
              onChange={(e) => setForm((p) => ({ ...p, mealIncluded: e.target.checked }))}
              className="h-4 w-4 accent-indigo-600"
            />
            <span className="text-sm text-slate-700">식사 포함</span>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-500">특이사항</span>
            <textarea
              rows={2}
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={loading}>취소</Button>
          <Button onClick={handleSubmit} disabled={loading}>
            {loading ? '추가 중...' : '추가'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function AccommodationDetailPage(): JSX.Element {
  const [catalogParams] = useSearchParams();
  const catalogReturn=catalogParams.get('returnTo');
  const safeCatalogReturn=catalogReturn&&(catalogReturn==='/dataset/places'||catalogReturn.startsWith('/dataset/places?'))?catalogReturn:null;
  const { accommodationId } = useParams<{ accommodationId: string }>();
  const navigate = useNavigate();
  const { accommodation, loading, refetch } = useAccommodation(accommodationId);
  const { updateAccommodation, loading: updating } = useUpdateAccommodation();
  const { deleteAccommodation, loading: deleting } = useDeleteAccommodation();
  const { uploadImages: uploadAccommodationImagesFromForm, loading: uploadingAccomImages } = useUploadAccommodationImages();
  const coverImageInputRef = useRef<HTMLInputElement | null>(null);

  const [editingAccom, setEditingAccom] = useState(false);
  const [accomDraft, setAccomDraft] = useState<{
    name: string;
    region: string;
    destination: string;
    phone: string;
    facilities: string;
    bookingMethod: string;
    bookingPriority: string;
    openingDate: string;
    closingDate: string;
  }>({
    name: '',
    region: '',
    destination: '',
    phone: '',
    facilities: '',
    bookingMethod: '',
    bookingPriority: '',
    openingDate: '',
    closingDate: '',
  });
  const [addOptionOpen, setAddOptionOpen] = useState(false);

  const handleCoverUploadChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!accommodationId) return;
    const files = e.target.files;
    if (!files?.length) return;
    try {
      await uploadAccommodationImagesFromForm(accommodationId, [files[0]!]);
      await refetch();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
    e.target.value = '';
  };

  if (loading) return <p className="text-sm text-slate-500">불러오는 중...</p>;
  if (!accommodation) return <p className="text-sm text-slate-500">숙소를 찾을 수 없습니다.</p>;

  const coverImage = accommodationDisplayImageUrl(accommodation);

  const startEditAccom = () => {
    setAccomDraft({
      name: accommodation.name,
      region: accommodation.region,
      destination: accommodation.destination,
      phone: accommodation.phone ?? '',
      facilities: accommodation.facilities ?? '',
      bookingMethod: accommodation.bookingMethod ?? '',
      bookingPriority: accommodation.bookingPriority ?? '',
      openingDate: accommodation.openingDate ?? '',
      closingDate: accommodation.closingDate ?? '',
    });
    setEditingAccom(true);
  };

  const saveAccom = async () => {
    await updateAccommodation(accommodation.id, {
      name: accomDraft.name,
      region: accomDraft.region,
      destination: accomDraft.destination,
      phone: accomDraft.phone || null,
      facilities: accomDraft.facilities || null,
      bookingMethod: accomDraft.bookingMethod || null,
      bookingPriority: accomDraft.bookingPriority || null,
      openingDate: accomDraft.openingDate || null,
      closingDate: accomDraft.closingDate || null,
    });
    await refetch();
    setEditingAccom(false);
  };

  const sourceFilters = [
    ['date', '날짜'], ['season', '시즌'], ['roomId', '객실'], ['currency', '통화'], ['level', '등급'], ['rateKind', '요금 종류'],
  ].flatMap(([key, label]) => {
    const value = catalogParams.get(key!);
    if (!value) return [];
    const labels: Record<string, string> = { OFF: '비수기', PEAK: '성수기', PURCHASE: '매입', SALE: '판매' };
    const room = key === 'roomId' && accommodation.options.find(option => option.id === value);
    return [`${label} ${room ? room.roomType : labels[value] ?? value}`];
  });
  const rooms = (
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-medium text-slate-800">
            {safeCatalogReturn ? '객실별 요금' : '객실 옵션'} ({accommodation.options.length}개)
          </h2>
          {safeCatalogReturn && accommodation.options.some(option => option.priceOffSeason != null) && <small className="ml-auto mr-3 text-slate-500">비수기 최저 {formatLowestOffSeasonPrices(accommodation.options)}</small>}
          <Button onClick={() => setAddOptionOpen(true)}>+ 옵션 추가</Button>
        </div>
        <div className={safeCatalogReturn ? "grid gap-2" : "grid gap-4"}>
          {accommodation.options.map((opt) => (
            <OptionCard
              key={opt.id}
              compact={!!safeCatalogReturn}
              opt={opt}
              accommodationId={accommodation.id}
              onDeleted={() => refetch()}
            />
          ))}
        </div>
      </div>
  );
  return (
    <section className={`mx-auto grid max-w-5xl gap-8 ${safeCatalogReturn ? 'place-workspace place-accommodation' : ''}`}>
      {safeCatalogReturn && <nav className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button className="min-h-10 font-semibold" onClick={() => navigate(safeCatalogReturn)}>← 장소 목록으로</button>
        <span className="text-slate-500">숙소 원본 · 전체 객실 요금</span>
        {sourceFilters.length > 0 && <small className="w-full text-slate-500">장소에서 본 조건 · {sourceFilters.join(' · ')}</small>}
      </nav>}
      <input
        ref={coverImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        disabled={uploadingAccomImages}
        onChange={handleCoverUploadChange}
      />
      {/* 헤더 */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4 flex-1">
          {!safeCatalogReturn && <button data-page-back onClick={() => returnToPage(navigate)} className="mt-1 text-slate-400 hover:text-slate-700 shrink-0">
            ← 목록
          </button>}
          {editingAccom ? (
            <label className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs text-slate-500">숙소명</span>
              <input
                type="text"
                value={accomDraft.name}
                onChange={(e) => setAccomDraft((p) => ({ ...p, name: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
              />
            </label>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-slate-900">{accommodation.name}</h1>
                {accommodation.bookingPriority && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_COLORS[accommodation.bookingPriority] ?? 'bg-slate-100 text-slate-500'}`}>
                    {accommodation.bookingPriority}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500">{accommodation.region} · {accommodation.destination}</p>
              {(accommodation.phone || accommodation.bookingMethod || accommodation.openingDate || accommodation.closingDate || accommodation.facilities) && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {accommodation.phone && <span>📞 {accommodation.phone}</span>}
                  {accommodation.bookingMethod && <span>예약: {accommodation.bookingMethod}</span>}
                  {accommodation.openingDate && <span>오픈: {accommodation.openingDate}</span>}
                  {accommodation.closingDate && <span>마감: {accommodation.closingDate}</span>}
                  {accommodation.facilities && <span>부대시설: {accommodation.facilities}</span>}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {editingAccom ? (
            <>
              <Button variant="outline" onClick={() => setEditingAccom(false)} disabled={updating || uploadingAccomImages}>취소</Button>
              <Button onClick={saveAccom} disabled={updating || uploadingAccomImages}>{updating ? '저장 중...' : '저장'}</Button>
            </>
          ) : (
            <>
              <Button
                variant="destructive"
                disabled={deleting}
                onClick={async () => {
                  if (!accommodationId) return;
                  if (!window.confirm('숙소를 삭제합니다. 되돌릴 수 없습니다. 계속할까요?')) return;
                  await deleteAccommodation(accommodationId);
                  returnToPage(navigate);
                }}
              >
                {deleting ? '삭제 중...' : '삭제'}
              </Button>
              <Button variant="outline" onClick={startEditAccom}><EditActionLabel>숙소 편집</EditActionLabel></Button>
            </>
          )}
        </div>
      </div>

      {safeCatalogReturn && !editingAccom && rooms}
      {/* 커버 이미지 */}
      <div className={safeCatalogReturn ? `relative overflow-hidden rounded-xl bg-slate-50 ${coverImage ? 'h-32' : 'h-14'}` : "relative h-64 w-full overflow-hidden rounded-3xl border border-slate-100 bg-slate-100 shadow"}>
        {coverImage ? (
          <img
            src={coverImage}
            alt={accommodation.name}
            className="h-full w-full object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400" aria-hidden>
            {!safeCatalogReturn && <span className="text-4xl leading-none">👣</span>}
            <span className="text-xs">대표 사진 없음</span>
          </div>
        )}
        <button
          type="button"
          disabled={uploadingAccomImages}
          onClick={() => coverImageInputRef.current?.click()}
          className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-white/95 text-slate-600 shadow-md backdrop-blur transition hover:bg-white hover:text-slate-900 disabled:opacity-50"
          aria-label="대표 사진 변경"
          title="대표 사진 변경"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} viewBox="0 0 24 24" aria-hidden>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"
            />
          </svg>
        </button>
        {uploadingAccomImages && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/50 text-sm font-medium text-slate-700">
            업로드 중…
          </div>
        )}
      </div>

      {editingAccom && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">지역</span>
            <AppSelect
              value={accomDraft.region}
              onChange={(e) => setAccomDraft((p) => ({ ...p, region: e.target.value }))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </AppSelect>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">목적지</span>
            <input
              type="text"
              value={accomDraft.destination}
              onChange={(e) => setAccomDraft((p) => ({ ...p, destination: e.target.value }))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">전화번호</span>
            <input
              type="text"
              value={accomDraft.phone}
              onChange={(e) => setAccomDraft((p) => ({ ...p, phone: e.target.value }))}
              placeholder="예: +976-9999-0000"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">예약 방식</span>
            <input
              type="text"
              value={accomDraft.bookingMethod}
              onChange={(e) => setAccomDraft((p) => ({ ...p, bookingMethod: e.target.value }))}
              placeholder="예: 전화예약"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">예약 우선순위</span>
            <AppSelect
              value={accomDraft.bookingPriority}
              onChange={(e) => setAccomDraft((p) => ({ ...p, bookingPriority: e.target.value }))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            >
              <option value="">-</option>
              <option value="1순위">1순위</option>
              <option value="2순위">2순위</option>
              <option value="3순위">3순위</option>
              <option value="보류">보류</option>
            </AppSelect>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">오픈일</span>
            <input
              type="text"
              value={accomDraft.openingDate}
              onChange={(e) => setAccomDraft((p) => ({ ...p, openingDate: e.target.value }))}
              placeholder="예: 6월 초"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500">마감일</span>
            <input
              type="text"
              value={accomDraft.closingDate}
              onChange={(e) => setAccomDraft((p) => ({ ...p, closingDate: e.target.value }))}
              placeholder="예: 9월 말"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <div className="flex flex-col gap-0.5 sm:col-span-2">
            <span className="text-xs font-medium text-slate-500">대표 사진 (목록·상단)</span>
            <span className="text-[11px] leading-snug text-slate-400">
              jpg, png, webp 한 장입니다. 위 커버 이미지 오른쪽 상단의 편집 아이콘으로 바꿀 수 있습니다. 대표 사진만 갱신되며 객실 옵션 사진과는 별개입니다. 옵션별 갤러리는 아래 카드에서 추가하세요.
            </span>
          </div>
          <label className="flex flex-col gap-0.5 sm:col-span-2">
            <span className="text-xs text-slate-500">부대시설</span>
            <input
              type="text"
              value={accomDraft.facilities}
              onChange={(e) => setAccomDraft((p) => ({ ...p, facilities: e.target.value }))}
              placeholder="예: 샤워실, 화장실, Wi-Fi"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
        </div>
      )}

      {(!safeCatalogReturn || editingAccom) && <Card className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap gap-6 text-sm">
          <div>
            <p className="text-slate-400 text-xs">총 옵션</p>
            <p className="font-semibold text-slate-900">{accommodation.options.length}개</p>
          </div>
          <div>
            <p className="text-slate-400 text-xs">최저 가격 (비수기)</p>
            <p className="font-semibold text-slate-900">
              {(() => {
                return formatLowestOffSeasonPrices(accommodation.options);
              })()}
            </p>
          </div>
          <div>
            <p className="text-slate-400 text-xs">등급 범위</p>
            <p className="font-semibold text-slate-900">
              {[...new Set(accommodation.options.map((o) => o.level))].map((l) => LEVEL_LABEL[l]).join(' / ')}
            </p>
          </div>
          <div>
            <p className="text-slate-400 text-xs">여행지</p>
            <p className="font-semibold text-slate-900">{accommodation.destination}</p>
          </div>
        </div>
      </Card>}

      {(!safeCatalogReturn || editingAccom) && rooms}
      <AddOptionModal
        open={addOptionOpen}
        accommodationId={accommodation.id}
        onClose={() => setAddOptionOpen(false)}
      />
    </section>
  );
}
