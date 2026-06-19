'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  removeAdminStudent,
  type AdminStudentRow,
  type ArchiveDetail,
  type ArchiveRecord,
} from '@/lib/data-api';
import {
  invalidateArchivesCache,
  loadArchiveDetail,
  loadAdminStudents,
  loadArchivesList,
  readArchiveDetailCacheEntry,
  readAdminStudentsCacheEntry,
  readArchivesListCacheEntry,
} from '@/lib/archives-cache';
import { cn } from '@/lib/utils';

type Tab = 'courses' | 'students' | 'active';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'courses', label: 'Archived Courses', icon: 'menu_book' },
  { id: 'students', label: 'Archived Students', icon: 'person_off' },
  { id: 'active', label: 'Active Items', icon: 'arrow_back' },
];

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function shortId(id: string) {
  return id.length > 10 ? `${id.slice(0, 8)}…` : id;
}

function levelLabel(record: ArchiveRecord, detail?: ArchiveDetail | null): string {
  const snap = detail?.snapshot ?? {};
  if (record.archive_type === 'course') {
    const course = snap.course as Record<string, unknown> | undefined;
    const level = String(course?.level ?? '').trim();
    if (level) return level.toUpperCase();
  }
  return record.archive_type === 'course' ? 'COURSE' : 'STUDENT';
}

function snapshotFilename(record: ArchiveDetail): string {
  const snap = record.snapshot ?? {};
  if (record.archive_type === 'course') {
    const course = snap.course as Record<string, unknown> | undefined;
    const slug = String(course?.slug ?? record.entity_id).replace(/[^a-z0-9_-]+/gi, '_');
    return `${slug}.json`;
  }
  const email = (snap.student as Record<string, unknown> | undefined)?.email;
  const base = typeof email === 'string' ? email.split('@')[0] : record.entity_id.slice(0, 8);
  return `student_${base}.json`;
}

function downloadSnapshot(detail: ArchiveDetail) {
  const blob = new Blob([JSON.stringify(detail.snapshot, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = snapshotFilename(detail);
  anchor.click();
  URL.revokeObjectURL(url);
}

function ArchiveListCard({
  record,
  selected,
  onSelect,
}: {
  record: ArchiveRecord;
  selected: boolean;
  onSelect: () => void;
}) {
  const stats = record.stats;
  const isCourse = record.archive_type === 'course';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'glass-panel-archive p-3 sm:p-padding-card rounded-xl border-l-4 text-left w-full transition-all group',
        selected
          ? 'border-l-primary bg-surface-container-high'
          : 'border-l-transparent hover:bg-surface-container-high'
      )}
    >
      <div className="flex justify-between items-start mb-2 sm:mb-3 gap-2">
        <span
          className={cn(
            'font-text-mono text-[10px] sm:text-text-xs px-2 py-0.5 rounded border uppercase tracking-wide',
            selected
              ? 'bg-primary-container/20 text-primary border-primary/20'
              : 'bg-surface-container-highest text-on-surface-variant border-outline-variant'
          )}
        >
          {isCourse ? 'COURSE' : 'STUDENT'}
        </span>
        <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant shrink-0">
          ID: {shortId(record.entity_id)}
        </span>
      </div>

      <h4
        className={cn(
          'font-text-base sm:font-text-xl text-text-base sm:text-text-xl mb-1 line-clamp-2',
          selected ? 'text-primary' : 'text-on-surface'
        )}
      >
        {record.title}
      </h4>

      <p className="font-text-xs sm:font-text-sm text-text-xs sm:text-text-sm text-on-surface-variant mb-3 sm:mb-4">
        Removed on {formatDate(record.deleted_at)}
        {record.deleted_by_name ? ` by ${record.deleted_by_name}` : ''}
      </p>

      {isCourse && (
        <div className="flex items-center justify-between pt-3 sm:pt-4 border-t border-outline-variant/30">
          <div className="flex gap-4">
            <div className="flex flex-col">
              <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase">
                Revenue
              </span>
              <span className="font-text-mono text-sm sm:text-base text-secondary">
                ${Number(stats.revenue ?? 0).toFixed(2)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase">
                Enrolled
              </span>
              <span className="font-text-mono text-sm sm:text-base text-secondary">{String(stats.enrollments ?? 0)}</span>
            </div>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full border border-outline-variant flex items-center justify-center group-hover:bg-primary/20 group-hover:border-primary transition-all">
            <MaterialIcon name="history" size={18} className="text-primary sm:text-[20px]" />
          </div>
        </div>
      )}

      {!isCourse && (
        <div className="flex gap-4 pt-3 sm:pt-4 border-t border-outline-variant/30">
          <div className="flex flex-col">
            <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase">
              Courses
            </span>
            <span className="font-text-mono text-sm sm:text-base text-secondary">{String(stats.enrollments ?? 0)}</span>
          </div>
          <div className="flex flex-col">
            <span className="font-text-xs text-[10px] sm:text-text-xs text-on-surface-variant uppercase">
              Watched
            </span>
            <span className="font-text-mono text-sm sm:text-base text-secondary">
              {String(stats.total_minutes_watched ?? 0)}m
            </span>
          </div>
        </div>
      )}
    </button>
  );
}

function SnapshotViewer({
  detail,
  loading,
}: {
  detail: ArchiveDetail | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="glass-panel-archive rounded-xl overflow-hidden h-full min-h-[420px]">
        <Skeleton className="h-full w-full rounded-xl" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="glass-panel-archive rounded-xl flex flex-col items-center justify-center min-h-[420px] p-8 text-center">
        <MaterialIcon name="inventory_2" size={48} className="text-on-surface-variant opacity-40 mb-4" />
        <p className="font-text-base text-on-surface-variant">
          Select an archived record to view the full snapshot.
        </p>
      </div>
    );
  }

  return (
    <div className="glass-panel-archive rounded-xl overflow-hidden h-full flex flex-col min-h-[420px]">
      <div className="bg-surface-container p-stack-md border-b border-outline-variant flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div className="min-w-0">
          <p className="font-text-mono text-text-xs text-primary uppercase tracking-widest mb-1">
            Data Snapshot Viewer
          </p>
          <h3 className="font-text-xl text-text-xl truncate">{snapshotFilename(detail)}</h3>
          <p className="font-text-xs text-text-xs text-on-surface-variant mt-1 truncate">
            {detail.title} · {levelLabel(detail, detail)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadSnapshot(detail)}
          className="bg-primary text-on-primary px-4 py-2 rounded font-text-mono text-text-mono uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all shrink-0"
        >
          <MaterialIcon name="download" size={16} filled />
          Export JSON
        </button>
      </div>
      <div className="bg-surface-container-lowest p-6 font-mono text-sm leading-relaxed code-scrollbar overflow-auto flex-1 max-h-[600px]">
        <pre className="text-on-surface-variant whitespace-pre-wrap break-words">
          {JSON.stringify(detail.snapshot, null, 2)}
        </pre>
      </div>
    </div>
  );
}

export function AdminArchivesView() {
  const [tab, setTab] = useState<Tab>('courses');
  const [archives, setArchives] = useState<ArchiveRecord[]>([]);
  const [activeStudents, setActiveStudents] = useState<AdminStudentRow[]>([]);
  const [selected, setSelected] = useState<ArchiveDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<AdminStudentRow | null>(null);
  const [removing, setRemoving] = useState(false);

  const loadArchives = useCallback(
    async (type: 'course' | 'student', options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) setLoading(true);
      setError('');
      try {
        const data = await loadArchivesList(type);
        setArchives(data.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load archives');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    []
  );

  const loadActiveStudents = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await loadAdminStudents();
      setActiveStudents(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (tab === 'active') {
      const cached = readAdminStudentsCacheEntry();
      if (cached) {
        setActiveStudents(cached.data.items);
        setLoading(false);
      } else {
        setLoading(true);
      }
      await loadActiveStudents({ silent: Boolean(cached) });
      return;
    }

    const type = tab === 'courses' ? 'course' : 'student';
    const cached = readArchivesListCacheEntry(type);
    if (cached) {
      setArchives(cached.data.items);
      setLoading(false);
    } else {
      setLoading(true);
    }
    await loadArchives(type, { silent: Boolean(cached) });
  }, [tab, loadArchives, loadActiveStudents]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filteredArchives = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return archives;
    return archives.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.entity_id.toLowerCase().includes(q) ||
        r.deleted_by_name?.toLowerCase().includes(q)
    );
  }, [archives, search]);

  const filteredActive = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter(
      (s) =>
        s.email.toLowerCase().includes(q) ||
        s.full_name?.toLowerCase().includes(q)
    );
  }, [activeStudents, search]);

  const openDetail = async (record: ArchiveRecord) => {
    const cached = readArchiveDetailCacheEntry(record.id);
    if (cached) {
      setSelected(cached.data);
    }
    setDetailLoading(!cached);
    setError('');
    try {
      const detail = await loadArchiveDetail(record.id);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load archive detail');
      if (!cached) setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRemoveStudent = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    setError('');
    try {
      await removeAdminStudent(removeTarget.id);
      invalidateArchivesCache({ listType: 'student', activeStudents: true });
      setRemoveTarget(null);
      setSelected(null);
      await loadActiveStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student');
    } finally {
      setRemoving(false);
    }
  };

  const handleExportAll = () => {
    if (selected) {
      downloadSnapshot(selected);
      return;
    }
    const payload =
      tab === 'active'
        ? { active_students: filteredActive }
        : { archives: filteredArchives };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `archives_${tab}_${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto w-full">
      <section className="mb-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="font-text-hero text-text-3xl md:text-text-hero text-primary leading-none mb-2">
              Archives
            </h2>
            <p className="max-w-2xl text-on-surface-variant font-text-base text-text-base">
              Deleted courses and removed students are stored here with full snapshots for audit and
              recovery reference.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              className={cn(
                'px-6 py-2 border rounded-full font-text-mono text-text-mono hover:bg-surface-container-high transition-all uppercase tracking-wider flex items-center gap-2',
                showSearch
                  ? 'border-primary text-primary bg-primary/10'
                  : 'border-outline text-on-surface'
              )}
            >
              <MaterialIcon name="filter_list" size={16} />
              Filter
            </button>
            <button
              type="button"
              onClick={handleExportAll}
              disabled={tab === 'active' ? filteredActive.length === 0 : filteredArchives.length === 0}
              className="px-6 py-2 border border-outline text-on-surface rounded-full font-text-mono text-text-mono hover:bg-surface-container-high transition-all uppercase tracking-wider flex items-center gap-2 disabled:opacity-40"
            >
              <MaterialIcon name="download" size={16} />
              Export
            </button>
          </div>
        </div>

        {showSearch && (
          <div className="mt-6 relative max-w-md">
            <MaterialIcon
              name="search"
              size={20}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none"
            />
            <input
              className="w-full bg-surface border border-outline-variant rounded-lg py-2 pl-10 pr-4 text-on-surface placeholder-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none font-text-sm"
              placeholder="Search archives…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}
      </section>

      <div className="flex w-full justify-between sm:justify-start gap-1.5 sm:gap-3 mb-10">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSelected(null);
                setSearch('');
              }}
              className={cn(
                'flex-1 sm:flex-none justify-center px-1 sm:px-6 py-2 rounded-full font-text-mono text-[9px] sm:text-text-mono uppercase tracking-widest flex items-center gap-1 sm:gap-2 transition-all whitespace-nowrap overflow-hidden text-ellipsis',
                active && item.id !== 'active' && 'bg-primary-container text-on-primary-container',
                active &&
                  item.id === 'active' &&
                  'border border-secondary text-secondary bg-surface-container-low',
                !active &&
                  item.id === 'active' &&
                  'border border-outline-variant text-secondary hover:bg-surface-container-low',
                !active &&
                  item.id !== 'active' &&
                  'bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest'
              )}
            >
              <MaterialIcon name={item.icon} size={14} className="sm:text-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3 mb-6">
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-grid">
          <Skeleton className="lg:col-span-5 h-96 rounded-xl" />
          <Skeleton className="lg:col-span-7 h-96 rounded-xl" />
        </div>
      ) : tab === 'active' ? (
        <div className="space-y-4">
          {filteredActive.length === 0 ? (
            <div className="glass-panel-archive rounded-xl p-12 text-center">
              <MaterialIcon name="group" size={40} className="mx-auto mb-3 text-on-surface-variant opacity-50" />
              <p className="text-on-surface-variant">No active students.</p>
            </div>
          ) : (
            filteredActive.map((student) => (
              <div
                key={student.id}
                className="glass-panel-archive rounded-xl p-padding-card flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <h4 className="font-text-xl text-on-surface truncate">
                    {student.full_name?.trim() || student.email}
                  </h4>
                  <p className="font-text-sm text-on-surface-variant mt-1">
                    {student.email} · {student.enrollment_count} enrollment(s) · joined{' '}
                    {formatDate(student.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRemoveTarget(student)}
                  className="px-4 py-2 rounded-lg border border-error/40 text-error hover:bg-error-container/20 font-text-mono text-text-mono uppercase tracking-wider text-sm transition-colors"
                >
                  Remove & archive
                </button>
              </div>
            ))
          )}
        </div>
      ) : filteredArchives.length === 0 ? (
        <div className="glass-panel-archive rounded-xl p-12 text-center">
          <MaterialIcon name="inventory_2" size={48} className="mx-auto mb-4 text-on-surface-variant opacity-50" />
          <p className="text-on-surface-variant">
            {search.trim()
              ? 'No archives match your search.'
              : `No archived ${tab === 'courses' ? 'courses' : 'students'} yet.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-grid">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-text-mono text-text-mono text-on-surface-variant uppercase tracking-widest px-1">
              Selected Archives
            </h3>
            <div className="space-y-4 max-h-[640px] overflow-y-auto code-scrollbar pr-1">
              {filteredArchives.map((record) => (
                <ArchiveListCard
                  key={record.id}
                  record={record}
                  selected={selected?.id === record.id}
                  onSelect={() => void openDetail(record)}
                />
              ))}
            </div>
          </div>
          <div className="lg:col-span-7">
            <SnapshotViewer detail={selected} loading={detailLoading} />
          </div>
        </div>
      )}

      <AlertDialog
        open={!!removeTarget}
        onOpenChange={(open) => !removing && !open && setRemoveTarget(null)}
      >
        <AlertDialogContent className="bg-[#0F0F0F] border-[#262626]">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove student?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{removeTarget?.full_name || removeTarget?.email}</strong> will be removed from
              the platform. Their profile, enrollments, and progress will be saved in Archives before
              deletion.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                void handleRemoveStudent();
              }}
            >
              {removing ? 'Removing…' : 'Remove & archive'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
