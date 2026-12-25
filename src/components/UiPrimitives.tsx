import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ReactNode } from 'react';

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1F3C]/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-xl border border-[#DCE7E5] bg-white shadow-xl animate-fade-up`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DCE7E5] px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-[#0D1F3C]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#516278]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#516278] transition-colors hover:bg-[#EFF6F5] hover:text-[#0D1F3C]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed text-[#516278]">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-sm font-medium text-[#0D1F3C] transition-colors hover:bg-[#F7FAFA] whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
            destructive ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'bg-[#0B7A75] hover:bg-[#08615D]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

// Clean unboxed semantic text indicator (no static pill capsules)
export function StatusText({ status, label }: { status: string; label?: string }) {
  const key = status.toLowerCase();
  const display = label || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  let colorClass = 'text-[#516278]';
  if (['available', 'verified', 'approved', 'completed', 'dispensed', 'in_stock', 'ok', 'success'].includes(key)) {
    colorClass = 'text-[#0B7A75]';
  } else if (['busy', 'pending', 'partial', 'checked_in', 'in_consultation', 'medium', 'warning', 'expiring_30', 'expiring_60', 'low'].includes(key)) {
    colorClass = 'text-[#B45309]';
  } else if (['on_leave', 'rejected', 'cancelled', 'expired', 'critical', 'high', 'out_of_stock'].includes(key)) {
    colorClass = 'text-[#B91C1C]';
  } else if (['booked', 'info', 'unverified'].includes(key)) {
    colorClass = 'text-[#1B3358]';
  }

  return <span className={`text-xs font-semibold tracking-wide ${colorClass}`}>{display}</span>;
}

export function KpiTile({
  label,
  value,
  sublabel,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: 'default' | 'teal' | 'warning' | 'danger';
  onClick?: () => void;
}) {
  const valueColor =
    tone === 'danger'
      ? 'text-[#B91C1C]'
      : tone === 'warning'
      ? 'text-[#B45309]'
      : tone === 'teal'
      ? 'text-[#0B7A75]'
      : 'text-[#0D1F3C]';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex flex-col justify-between rounded-xl border border-[#DCE7E5] bg-white p-5 text-left transition-colors ${
        onClick ? 'cursor-pointer hover:border-[#0B7A75]/50 hover:bg-[#F7FAFA]' : ''
      }`}
    >
      <span className="text-xs font-medium text-[#516278]">{label}</span>
      <span className={`mt-2 font-mono-num text-3xl font-semibold tracking-tight ${valueColor}`}>{value}</span>
      {sublabel && <span className="mt-1.5 text-xs text-[#516278]">{sublabel}</span>}
    </Wrapper>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DCE7E5] bg-[#F7FAFA] px-6 py-12 text-center">
      <h4 className="text-base font-semibold text-[#0D1F3C]">{title}</h4>
      <p className="mt-1.5 max-w-md text-sm text-[#516278]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-[#0B7A75] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#08615D]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full animate-pulse rounded-lg bg-[#EFF6F5]" />
      ))}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between border-t border-[#DCE7E5] pt-4 text-xs text-[#516278]">
      <span>
        Page <strong className="font-mono-num text-[#0D1F3C]">{page}</strong> of{' '}
        <strong className="font-mono-num text-[#0D1F3C]">{totalPages}</strong>
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E5] px-3 py-1.5 font-medium text-[#0D1F3C] transition-colors hover:bg-[#F7FAFA] disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E5] px-3 py-1.5 font-medium text-[#0D1F3C] transition-colors hover:bg-[#F7FAFA] disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
