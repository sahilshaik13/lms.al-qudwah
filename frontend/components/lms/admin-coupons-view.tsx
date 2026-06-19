'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionButton, NavActionButton, GREEN_BUTTON_HOVER } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  getAdminCoupons,
  getInstructorCourses,
  updateAdminCoupon,
} from '@/lib/data-api';
import { formatApiError } from '@/lib/format-api-error';
import type { Coupon, Course } from '@/lib/types';
import { cn } from '@/lib/utils';

type CouponDisplayStatus = 'active' | 'inactive' | 'expired';

interface CouponFormState {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_val: string;
  max_uses: string;
  expires_at: string;
  course_id: string;
  is_active: boolean;
  first_enrollment_only: boolean;
}

const EMPTY_FORM: CouponFormState = {
  code: '',
  discount_type: 'percent',
  discount_val: '20',
  max_uses: '',
  expires_at: '',
  course_id: '',
  is_active: true,
  first_enrollment_only: false,
};

function getCouponStatus(coupon: Coupon): CouponDisplayStatus {
  if (!coupon.is_active) return 'inactive';
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) return 'expired';
  if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses) return 'expired';
  return 'active';
}

function usagePercent(coupon: Coupon): number {
  if (coupon.max_uses == null || coupon.max_uses <= 0) {
    return coupon.used_count > 0 ? 8 : 0;
  }
  return Math.min(100, (coupon.used_count / coupon.max_uses) * 100);
}

function formatDiscount(coupon: Coupon): string {
  if (coupon.discount_type === 'percent') return `${coupon.discount_val}% OFF`;
  return `$${coupon.discount_val} OFF`;
}

function formatCreated(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function couponToForm(coupon: Coupon): CouponFormState {
  return {
    code: coupon.code,
    discount_type: coupon.discount_type,
    discount_val: String(coupon.discount_val),
    max_uses: coupon.max_uses != null ? String(coupon.max_uses) : '',
    expires_at: coupon.expires_at ? coupon.expires_at.slice(0, 10) : '',
    course_id: coupon.course_id ?? '',
    is_active: coupon.is_active,
    first_enrollment_only: Boolean(coupon.first_enrollment_only),
  };
}

function StatusBadge({ status }: { status: CouponDisplayStatus }) {
  const isActive = status === 'active';
  const isExpired = status === 'expired';

  return (
    <span
      className={cn(
        'font-text-mono text-text-mono bg-surface-variant px-3 py-1 rounded-full border border-outline-variant inline-flex items-center gap-2 w-fit uppercase tracking-wide text-xs',
        isExpired ? 'text-on-surface-variant' : 'text-on-surface'
      )}
    >
      <span
        className={cn(
          'w-2 h-2 rounded-full',
          isActive && 'bg-primary animate-pulse',
          status === 'inactive' && 'bg-outline',
          isExpired && 'bg-outline'
        )}
      />
      {isActive ? 'Active' : isExpired ? 'Expired' : 'Inactive'}
    </span>
  );
}

function CouponCard({
  coupon,
  busy,
  onEdit,
  onToggle,
  onDelete,
}: {
  coupon: Coupon;
  busy: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const status = getCouponStatus(coupon);
  const percent = usagePercent(coupon);
  const isExpired = status === 'expired';
  const isActive = status === 'active';

  return (
    <article
      className={cn(
        'bg-[#0F0F0F] border border-[#262626] rounded-xl p-4 sm:p-padding-card flex flex-col relative overflow-hidden group hover:border-outline transition-colors',
        isExpired && 'opacity-75'
      )}
    >
      {isActive && (
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />
      )}

      <div className="flex justify-between items-start mb-4 sm:mb-6 relative z-10 gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <StatusBadge status={status} />
          <h3
            className={cn(
              'font-text-xl sm:font-text-2xl text-text-xl sm:text-text-2xl text-on-surface tracking-tight mt-1 sm:mt-2 truncate',
              isExpired && 'text-on-surface-variant line-through decoration-outline'
            )}
          >
            {coupon.code}
          </h3>
          <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant mt-1">
            Created: {formatCreated(coupon.created_at)}
          </span>
          {coupon.course_title ? (
            <span className="font-text-xs text-[10px] sm:text-text-xs text-primary truncate">
              {coupon.course_title}
            </span>
          ) : (
            <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant">All published courses</span>
          )}
          {coupon.first_enrollment_only && (
            <span className="font-text-xs text-[10px] sm:text-text-xs text-secondary mt-1 inline-flex items-center gap-1">
              <MaterialIcon name="person_add" size={14} />
              First enrollment only
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={busy || coupon.used_count > 0}
          onClick={onDelete}
          className="text-on-surface-variant hover:text-destructive transition-colors p-1 disabled:opacity-40 shrink-0"
          aria-label="Delete coupon"
        >
          <MaterialIcon name="delete" size={18} className="sm:text-[20px]" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4 sm:mb-6 relative z-10 flex-grow">
        <div>
          <span className="block font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant mb-1">
            Discount
          </span>
          <span
            className={cn(
              'font-text-lg sm:font-text-xl text-text-lg sm:text-text-xl font-bold',
              isExpired ? 'text-on-surface-variant' : 'text-secondary'
            )}
          >
            {formatDiscount(coupon)}
          </span>
        </div>
        <div>
          <span className="block font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant mb-1">
            Usage
          </span>
          <span
            className={cn(
              'font-text-sm sm:font-text-base text-text-sm sm:text-text-base',
              isExpired ? 'text-on-surface-variant' : 'text-on-surface'
            )}
          >
            {coupon.used_count}
            <span className="text-on-surface-variant text-xs sm:text-sm">
              {coupon.max_uses != null ? ` / ${coupon.max_uses}` : ' / ∞'}
            </span>
          </span>
        </div>
      </div>

      <div className="w-full bg-surface rounded-full h-1 sm:h-1.5 mb-4 sm:mb-6 relative z-10">
        <div
          className={cn(
            'h-1 sm:h-1.5 rounded-full transition-all',
            isExpired ? 'bg-outline' : percent >= 100 ? 'bg-outline' : 'bg-primary'
          )}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="flex gap-2 relative z-10 mt-auto border-t border-outline-variant pt-3 sm:pt-4">
        <button
          type="button"
          disabled={busy}
          onClick={onEdit}
          className={cn(
            'flex-1 bg-surface-variant text-on-surface font-text-sm text-text-sm py-2 rounded-lg flex justify-center items-center gap-2 border border-outline-variant disabled:opacity-50',
            GREEN_BUTTON_HOVER
          )}
        >
          <MaterialIcon name="edit" size={18} />
          Edit
        </button>
        {isActive ? (
          <button
            type="button"
            disabled={busy}
            onClick={onToggle}
            className={cn(
              'flex-1 bg-surface text-error font-text-sm text-text-sm py-2 rounded-lg transition-colors flex justify-center items-center gap-2 border border-outline-variant disabled:opacity-50',
              GREEN_BUTTON_HOVER
            )}
          >
            <MaterialIcon name="block" size={18} />
            Deactivate
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || isExpired}
            onClick={onToggle}
            className={cn(
              'flex-1 bg-surface text-on-surface font-text-sm text-text-sm py-2 rounded-lg flex justify-center items-center gap-2 border border-outline-variant disabled:opacity-50 disabled:cursor-not-allowed',
              GREEN_BUTTON_HOVER
            )}
          >
            <MaterialIcon name="restore" size={18} />
            {isExpired ? 'Expired' : 'Activate'}
          </button>
        )}
      </div>
    </article>
  );
}

function CouponFormFields({
  form,
  setForm,
  editing,
  courses,
}: {
  form: CouponFormState;
  setForm: React.Dispatch<React.SetStateAction<CouponFormState>>;
  editing: boolean;
  courses: Course[];
}) {
  return (
    <div className="space-y-4">
      <div className="form-field">
        <label className="form-label">Coupon code</label>
        <input
          className="form-input-dark font-mono uppercase"
          value={form.code}
          disabled={editing}
          placeholder="RAMADAN2024"
          onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="form-field">
          <label className="form-label">Discount type</label>
          <select
            className="form-input-dark"
            value={form.discount_type}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                discount_type: e.target.value as 'percent' | 'fixed',
              }))
            }
          >
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed amount off</option>
          </select>
        </div>
        <div className="form-field">
          <label className="form-label">Value</label>
          <input
            className="form-input-dark"
            type="number"
            min={0}
            step={form.discount_type === 'percent' ? 1 : 0.01}
            max={form.discount_type === 'percent' ? 100 : undefined}
            value={form.discount_val}
            onChange={(e) => setForm((prev) => ({ ...prev, discount_val: e.target.value }))}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="form-field">
          <label className="form-label">Max uses (optional)</label>
          <input
            className="form-input-dark"
            type="number"
            min={1}
            placeholder="Unlimited"
            value={form.max_uses}
            onChange={(e) => setForm((prev) => ({ ...prev, max_uses: e.target.value }))}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Expires (optional)</label>
          <input
            className="form-input-dark"
            type="date"
            value={form.expires_at}
            onChange={(e) => setForm((prev) => ({ ...prev, expires_at: e.target.value }))}
          />
        </div>
      </div>

      <div className="form-field">
        <label className="form-label">Course scope</label>
        <select
          className="form-input-dark"
          value={form.course_id}
          onChange={(e) => setForm((prev) => ({ ...prev, course_id: e.target.value }))}
        >
          <option value="">All published courses</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-on-surface-variant">
          Only published courses can use coupons.
        </p>
      </div>

      <label className="flex items-start gap-3 text-sm text-on-surface">
        <input
          type="checkbox"
          checked={form.first_enrollment_only}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, first_enrollment_only: e.target.checked }))
          }
          className="mt-0.5 rounded border-outline-variant"
        />
        <span>
          <span className="block font-medium">First enrollment only</span>
          <span className="block text-xs text-on-surface-variant mt-0.5">
            Only students enrolling in their first course on the platform can use this code.
          </span>
        </span>
      </label>

      <label className="flex items-center gap-3 text-sm text-on-surface">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
          className="rounded border-outline-variant"
        />
        Active immediately
      </label>
    </div>
  );
}

export function AdminCouponsView() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [couponData, courseData] = await Promise.all([
        getAdminCoupons(),
        getInstructorCourses().catch(() => [] as Course[]),
      ]);
      setCoupons(couponData.items);
      setCourses(courseData);
      setError('');
    } catch (err) {
      setError(formatApiError(err, 'Failed to load coupons'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const publishedCourses = useMemo(
    () => courses.filter((course) => course.status === 'published'),
    [courses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return coupons;
    return coupons.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.course_title?.toLowerCase().includes(q)
    );
  }, [coupons, search]);

  const activeCount = useMemo(
    () => coupons.filter((c) => getCouponStatus(c) === 'active').length,
    [coupons]
  );

  const totalUses = useMemo(
    () => coupons.reduce((sum, c) => sum + c.used_count, 0),
    [coupons]
  );

  const openCreate = () => {
    setEditingCoupon(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setForm(couponToForm(coupon));
    setDialogOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = {
        discount_type: form.discount_type,
        discount_val: Number(form.discount_val),
        max_uses: form.max_uses ? Number(form.max_uses) : null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        course_id: form.course_id || null,
        is_active: form.is_active,
        first_enrollment_only: form.first_enrollment_only,
      };

      if (editingCoupon) {
        await updateAdminCoupon(editingCoupon.id, payload);
      } else {
        await createAdminCoupon({
          code: form.code.trim(),
          ...payload,
        });
      }

      setDialogOpen(false);
      setEditingCoupon(null);
      setForm(EMPTY_FORM);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, editingCoupon ? 'Could not update coupon' : 'Could not create coupon'));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (coupon: Coupon) => {
    setBusyId(coupon.id);
    setError('');
    try {
      await updateAdminCoupon(coupon.id, { is_active: !coupon.is_active });
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Update failed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (coupon: Coupon) => {
    if (!confirm(`Delete coupon ${coupon.code}?`)) return;
    setBusyId(coupon.id);
    setError('');
    try {
      await deleteAdminCoupon(coupon.id);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Delete failed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full space-y-stack-lg">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
        <div>
          <h2 className="font-text-2xl text-text-2xl sm:font-text-3xl sm:text-text-3xl text-on-surface mb-2">Coupon Management</h2>
          <p className="font-text-sm text-text-sm text-on-surface-variant mt-2">
            Discount codes for paid courses. 100% off coupons allow enrollment without payment.
          </p>
        </div>
        <ActionButton
          onClick={openCreate}
          className="w-full md:w-auto px-6 py-3 rounded-lg shadow-lg shadow-primary/20 whitespace-nowrap text-black hover:text-black"
        >
          <MaterialIcon name="add" size={20} filled />
          Create New Coupon
        </ActionButton>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-gutter-grid">
        <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-3 sm:p-padding-card flex flex-col justify-center">
          <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase tracking-wider mb-0.5 sm:mb-1">
            Active Coupons
          </span>
          <span className="font-text-2xl text-2xl sm:font-text-3xl sm:text-text-3xl text-primary">{activeCount}</span>
        </div>
        <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-3 sm:p-padding-card flex flex-col justify-center relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-secondary/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
          <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase tracking-wider mb-0.5 sm:mb-1 relative z-10">
            Total Redemptions
          </span>
          <span className="font-text-2xl text-2xl sm:font-text-3xl sm:text-text-3xl text-secondary relative z-10">{totalUses}</span>
        </div>
        <div className="col-span-2 md:col-span-1 bg-[#0F0F0F] border border-[#262626] rounded-xl p-3 sm:p-4 flex items-center">
          <div className="relative w-full">
            <MaterialIcon
              name="search"
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none sm:text-[20px]"
            />
            <input
              className="w-full bg-surface border border-outline-variant rounded-lg py-2 pl-9 pr-3 sm:pl-10 sm:pr-4 text-on-surface placeholder-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all font-text-sm text-text-sm"
              placeholder="Search codes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-gutter-grid">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-12 text-center">
          <MaterialIcon name="sell" size={48} className="mx-auto mb-4 text-on-surface-variant opacity-50" />
          <p className="font-text-base text-on-surface-variant">
            {search.trim() ? 'No coupons match your search.' : 'No coupons yet. Create your first discount code.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-gutter-grid">
          {filtered.map((coupon) => (
            <CouponCard
              key={coupon.id}
              coupon={coupon}
              busy={busyId === coupon.id}
              onEdit={() => openEdit(coupon)}
              onToggle={() => void toggleActive(coupon)}
              onDelete={() => void handleDelete(coupon)}
            />
          ))}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditingCoupon(null);
            setForm(EMPTY_FORM);
          }
        }}
      >
        <DialogContent className="max-h-[min(92dvh,100%)] overflow-y-auto sm:max-w-lg bg-[#0F0F0F] border-[#262626] text-on-surface">
          <DialogHeader>
            <DialogTitle className="font-text-xl text-on-surface">
              {editingCoupon ? 'Edit coupon' : 'Create new coupon'}
            </DialogTitle>
            <DialogDescription className="text-on-surface-variant">
              {editingCoupon
                ? 'Update discount rules and availability.'
                : 'Set a unique code students can apply at enrollment.'}
            </DialogDescription>
          </DialogHeader>

          <CouponFormFields
            form={form}
            setForm={setForm}
            editing={Boolean(editingCoupon)}
            courses={publishedCourses}
          />

          <DialogFooter className="gap-2 sm:gap-2">
            <ActionButton
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
              className="px-4 py-2 rounded-lg"
            >
              Cancel
            </ActionButton>
            <ActionButton
              onClick={() => void handleSave()}
              loading={saving}
              loadingText="Saving…"
              disabled={!editingCoupon && !form.code.trim()}
              className="px-4 py-2 rounded-lg text-black hover:text-black"
            >
              {editingCoupon ? 'Save changes' : 'Create coupon'}
            </ActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
