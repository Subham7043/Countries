import React from 'react';
import { Smartphone } from 'lucide-react';
import { formatINR } from '../../types/friendly';

interface UPIPaymentButtonProps {
  amount: number;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
  onClick: () => void;
}

export const UPIPaymentButton: React.FC<UPIPaymentButtonProps> = ({
  amount,
  label,
  disabled = false,
  compact = false,
  onClick,
}) => {
  const buttonText = label || `PAY ${formatINR(amount)} NOW`;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`${
        compact ? 'px-3 py-1.5 text-xs rounded-lg' : 'px-4 py-2.5 text-xs rounded-xl'
      } bg-emerald-600 hover:bg-emerald-700 text-white font-bold tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0`}
    >
      <Smartphone className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      <span>{buttonText}</span>
    </button>
  );
};
