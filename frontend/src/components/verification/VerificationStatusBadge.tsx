import React from 'react';
import Icon from '../common/Icon';
import { VerificationStatus, VerificationType } from '../../types/verification';
import { getVerificationStatusLabel, getVerificationTypeLabel } from '../../utils/verificationStore';

interface VerificationStatusBadgeProps {
  status: VerificationStatus;
  size?: 'sm' | 'md';
}

export const VerificationStatusBadge: React.FC<VerificationStatusBadgeProps> = ({
  status,
  size = 'sm',
}) => {
  const paddingClass = size === 'md' ? 'px-3.5 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]';

  switch (status) {
    case 'VERIFIED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 ${paddingClass}`}
        >
          <Icon name="verified" className="text-[14px]" />
          <span>{getVerificationStatusLabel(status)}</span>
        </span>
      );
    case 'PENDING':
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/35 ${paddingClass}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          <span>{getVerificationStatusLabel(status)}</span>
        </span>
      );
    case 'REJECTED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/35 ${paddingClass}`}
        >
          <Icon name="cancel" className="text-[14px]" />
          <span>{getVerificationStatusLabel(status)}</span>
        </span>
      );
    case 'RESUBMISSION_REQUIRED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-wider bg-orange-500/15 text-orange-300 border border-orange-500/35 ${paddingClass}`}
        >
          <Icon name="refresh" className="text-[14px]" />
          <span>{getVerificationStatusLabel(status)}</span>
        </span>
      );
    case 'NOT_SUBMITTED':
    default:
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-wider bg-surface-container text-on-surface-variant border border-surface-container-highest/80 ${paddingClass}`}
        >
          <Icon name="pending" className="text-[14px]" />
          <span>{getVerificationStatusLabel('NOT_SUBMITTED')}</span>
        </span>
      );
  }
};

interface VerificationTypeBadgeProps {
  type?: VerificationType | null;
}

export const VerificationTypeBadge: React.FC<VerificationTypeBadgeProps> = ({ type }) => {
  if (!type) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-container text-outline border border-surface-container-highest/60">
        <span>Not Specified</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
        type === 'GST_REGISTERED'
          ? 'bg-primary/15 text-primary border-primary/30'
          : 'bg-secondary/15 text-secondary border-secondary/30'
      }`}
    >
      <Icon name={type === 'GST_REGISTERED' ? 'domain' : 'person'} className="text-[13px]" />
      <span>{getVerificationTypeLabel(type)}</span>
    </span>
  );
};
