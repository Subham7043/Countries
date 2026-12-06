import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { formatINR } from '../../types/friendly';

interface UPIQRCodeProps {
  upiUri: string;
  receiverName: string;
  receiverUpiId: string;
  amount: number;
  fallbackQrImageUrl?: string;
}

export const UPIQRCode: React.FC<UPIQRCodeProps> = ({
  upiUri,
  receiverName,
  receiverUpiId,
  amount,
  fallbackQrImageUrl,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0B162C',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [upiUri]);

  const handleCopyUpi = async () => {
    if (!receiverUpiId) return;
    await navigator.clipboard.writeText(receiverUpiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-3">
      {qrDataUrl ? (
        <div className="bg-white p-2.5 rounded-xl border border-slate-200">
          <img
            src={qrDataUrl}
            alt={`UPI QR Code to pay ${formatINR(amount)} to ${receiverName}`}
            className="w-48 h-48 object-contain"
          />
        </div>
      ) : fallbackQrImageUrl ? (
        <div className="bg-white p-2.5 rounded-xl border border-slate-200">
          <img
            src={fallbackQrImageUrl}
            alt={`UPI QR Code for ${receiverName}`}
            referrerPolicy="no-referrer"
            className="w-48 h-48 object-contain"
          />
        </div>
      ) : (
        <div className="w-48 h-48 rounded-xl bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-slate-400">
          <QrCode className="w-8 h-8 mb-2" />
          <p className="text-xs">QR unavailable until UPI ID is configured</p>
        </div>
      )}

      <div className="space-y-1">
        <p className="text-xs font-bold text-slate-900">
          Scan with Google Pay, PhonePe, Paytm, or BHIM
        </p>
        <p className="text-[11px] text-slate-500">
          Paying <span className="font-mono-num font-semibold text-slate-800">{formatINR(amount)}</span> to {receiverName}
        </p>
      </div>

      {receiverUpiId && (
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-xs font-mono-num text-slate-700">{receiverUpiId}</span>
          <button
            type="button"
            onClick={handleCopyUpi}
            className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy UPI ID'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
