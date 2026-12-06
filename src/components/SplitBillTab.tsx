import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  Receipt,
  Sparkles,
  Upload,
  X,
  XCircle,
  ArrowRightLeft,
} from 'lucide-react';
import { extractBillWithAI, fileToBase64, uploadAssetFile } from '../lib/api';
import {
  confirmSettlement,
  markSettlementPaid,
  reviewBill,
  submitBill,
} from '../lib/firestoreService';
import {
  Bill,
  BillSplitItem,
  computeEqualSplits,
  formatINR,
  GroupData,
  GroupMember,
  roundCurrency,
  Settlement,
  UserPublic,
} from '../types/friendly';
import { UPIPaymentButton } from './upi/UPIPaymentButton';
import { UPIPaymentModal, UpiPaymentTarget } from './upi/UPIPaymentModal';

interface SplitBillTabProps {
  group: GroupData;
  members: GroupMember[];
  bills: Bill[];
  settlements: Settlement[];
  currentUser: UserPublic;
  isAdmin: boolean;
}

export const SplitBillTab: React.FC<SplitBillTabProps> = ({
  group,
  members,
  bills,
  settlements,
  currentUser,
  isAdmin,
}) => {
  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);

  const [merchantName, setMerchantName] = useState('');
  const [description, setDescription] = useState('');
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [taxAmountInput, setTaxAmountInput] = useState('0');
  const [extractedItems, setExtractedItems] = useState<string[]>([]);
  const [fileUrl, setFileUrl] = useState('');
  const [fileType, setFileType] = useState<'image' | 'pdf' | 'manual'>('manual');
  const [previewSrc, setPreviewSrc] = useState('');

  const [paymentMode, setPaymentMode] = useState<'group_fund' | 'personal_paid'>('group_fund');
  const [paidByUid, setPaidByUid] = useState(currentUser.uid);
  const [splitType, setSplitType] = useState<'equal' | 'unequal'>('equal');
  const [customShares, setCustomShares] = useState<Record<string, string>>({});

  const [extracting, setExtracting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Live camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Settlement payment ref modal inline state
  const [payingSettlementId, setPayingSettlementId] = useState<string | null>(null);
  const [settlementRef, setSettlementRef] = useState('');
  const [upiTarget, setUpiTarget] = useState<UpiPaymentTarget | null>(null);

  const totalAmount = Math.max(0, Number(totalAmountInput) || 0);
  const taxAmount = Math.max(0, Number(taxAmountInput) || 0);

  const equalResult = useMemo(
    () => computeEqualSplits(totalAmount, activeMembers),
    [totalAmount, activeMembers],
  );

  const activeSplits: BillSplitItem[] = useMemo(() => {
    if (splitType === 'equal') return equalResult.splits;
    return activeMembers.map((m) => ({
      uid: m.uid,
      name: m.fullName,
      shareAmount: roundCurrency(Math.max(0, Number(customShares[m.uid]) || 0)),
    }));
  }, [splitType, equalResult.splits, activeMembers, customShares]);

  const customTotalSum = useMemo(
    () => roundCurrency(activeSplits.reduce((sum, s) => sum + s.shareAmount, 0)),
    [activeSplits],
  );

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const processSelectedFile = async (file: File) => {
    setError(null);
    setSuccessMsg(null);
    const isPdf = file.type === 'application/pdf';
    setFileType(isPdf ? 'pdf' : 'image');
    setPreviewSrc(isPdf ? '' : URL.createObjectURL(file));

    setExtracting(true);
    try {
      const [base64, uploadedUrl] = await Promise.all([
        fileToBase64(file),
        uploadAssetFile(file),
      ]);
      setFileUrl(uploadedUrl);

      const extracted = await extractBillWithAI(base64, file.type || 'image/jpeg', description);
      if (extracted.merchantName) setMerchantName(extracted.merchantName);
      if (extracted.billDate) setBillDate(extracted.billDate);
      if (extracted.totalAmount > 0) setTotalAmountInput(String(extracted.totalAmount));
      if (extracted.taxAmount >= 0) setTaxAmountInput(String(extracted.taxAmount));
      if (extracted.items.length > 0) setExtractedItems(extracted.items);

      setSuccessMsg(
        extracted.totalAmount > 0
          ? `Extracted ₹${extracted.totalAmount} from ${extracted.merchantName || 'receipt'}. Verify or edit before submitting.`
          : 'Bill uploaded. Enter or adjust the bill total below.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'AI extraction encountered an issue. Please enter the bill details manually.',
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const openCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setError('Camera permission denied or unavailable. Please upload a photo from your device instead.');
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      closeCamera();
      if (blob) {
        const captured = new File([blob], `bill_${Date.now()}.jpg`, { type: 'image/jpeg' });
        void processSelectedFile(captured);
      }
    }, 'image/jpeg', 0.9);
  };

  const handleConfirmSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (totalAmount <= 0) {
      setError('Please enter a valid bill total greater than ₹0.');
      return;
    }
    if (!merchantName.trim() || !description.trim()) {
      setError('Please enter the shop/restaurant name and an expense description.');
      return;
    }
    if (activeMembers.length === 0) {
      setError('No active group members to split across.');
      return;
    }
    if (splitType === 'unequal' && Math.abs(customTotalSum - totalAmount) > 0.5) {
      setError(`Unequal split total (${formatINR(customTotalSum)}) must match bill total (${formatINR(totalAmount)}).`);
      return;
    }

    const payer = activeMembers.find((m) => m.uid === paidByUid) || activeMembers[0];

    setSubmitting(true);
    try {
      await submitBill({
        groupId: group.id,
        submittedByUid: currentUser.uid,
        submittedByName: currentUser.fullName,
        merchantName: merchantName.trim(),
        description: description.trim(),
        billDate,
        totalAmount: roundCurrency(totalAmount),
        taxAmount: roundCurrency(taxAmount),
        fileUrl,
        fileType,
        paymentMode,
        paidByUid: paymentMode === 'group_fund' ? group.adminUid : payer.uid,
        paidByName: paymentMode === 'group_fund' ? 'Group Fund' : payer.fullName,
        splitType,
        activeMemberCount: activeMembers.length,
        perPersonShare: equalResult.perPersonShare,
        splits: activeSplits,
        extractedItems,
      });
      setMerchantName('');
      setDescription('');
      setTotalAmountInput('');
      setTaxAmountInput('0');
      setExtractedItems([]);
      setFileUrl('');
      setPreviewSrc('');
      setFileType('manual');
      setSuccessMsg('Bill submitted! Group admin can now review and approve it into the ledger.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewBill = async (bill: Bill, approve: boolean) => {
    setError(null);
    try {
      await reviewBill({
        group,
        adminUid: currentUser.uid,
        adminName: currentUser.fullName,
        bill,
        approve,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review bill.');
    }
  };

  return (
    <div className="space-y-6">
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{successMsg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Bill Upload, Extraction & Details */}
        <form onSubmit={handleConfirmSplit} className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Split a Bill</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a bill photo, PDF, or capture with camera for AI extraction, then verify before splitting equally across {activeMembers.length} friends.
            </p>
          </div>

          {/* Upload & Camera Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="p-3.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 transition-colors flex flex-col items-center justify-center text-center cursor-pointer">
              <Upload className="w-5 h-5 text-blue-700 mb-1.5" />
              <span className="text-xs font-semibold text-slate-800">Upload Photo</span>
              <span className="text-[11px] text-slate-500">JPG, PNG, WebP</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>

            <label className="p-3.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 transition-colors flex flex-col items-center justify-center text-center cursor-pointer">
              <FileText className="w-5 h-5 text-blue-700 mb-1.5" />
              <span className="text-xs font-semibold text-slate-800">Upload PDF Bill</span>
              <span className="text-[11px] text-slate-500">Digital invoices</span>
              <input type="file" accept="application/pdf" onChange={handleFileChange} className="hidden" />
            </label>

            <button
              type="button"
              onClick={openCamera}
              className="p-3.5 rounded-xl border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 transition-colors flex flex-col items-center justify-center text-center cursor-pointer"
            >
              <Camera className="w-5 h-5 text-blue-700 mb-1.5" />
              <span className="text-xs font-semibold text-slate-800">Capture Camera</span>
              <span className="text-[11px] text-slate-500">Snap paper bill</span>
            </button>
          </div>

          {extracting && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center gap-2.5 text-xs text-blue-900">
              <Sparkles className="w-4 h-4 text-blue-700 animate-spin" />
              <span>Reading receipt details with AI document extraction...</span>
            </div>
          )}

          {(previewSrc || fileUrl) && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {previewSrc ? (
                  <img
                    src={previewSrc}
                    alt="Uploaded bill"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                  />
                ) : (
                  <FileText className="w-8 h-8 text-blue-700 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {fileType === 'pdf' ? 'PDF Bill Attached' : 'Bill Image Attached'}
                  </p>
                  <p className="text-[11px] text-slate-500">Ready for review and split</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewSrc('');
                  setFileUrl('');
                  setFileType('manual');
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop / Restaurant Name</label>
              <input
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="e.g. Campus Canteen / Stationery"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expense Date</label>
              <input
                type="date"
                required
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Lab manuals, group lunch, printouts"
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Bill Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={totalAmountInput}
                onChange={(e) => setTotalAmountInput(e.target.value)}
                placeholder="800"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax / GST Included (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={taxAmountInput}
                onChange={(e) => setTaxAmountInput(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>

          {extractedItems.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-semibold text-slate-700 mb-2">Extracted Line Items</p>
              <ul className="space-y-1 text-xs text-slate-600 max-h-32 overflow-y-auto">
                {extractedItems.map((item, idx) => (
                  <li key={`${item}_${idx}`} className="flex items-center justify-between">
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Payment Mode */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-800">Expense Payment Mode</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMode('group_fund')}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMode === 'group_fund'
                    ? 'border-[#0F1E3D] bg-[#0F1E3D]/5'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">A. Group Fund Expense</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Deducted from centralized fund ({formatINR(group.availableBalance)} available) after admin approval.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('personal_paid')}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMode === 'personal_paid'
                    ? 'border-[#0F1E3D] bg-[#0F1E3D]/5'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">B. Personally Paid Expense</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  One friend paid upfront; calculates how much others owe that friend.
                </p>
              </button>
            </div>

            {paymentMode === 'personal_paid' && (
              <div className="pt-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Paid Personally By</label>
                <select
                  value={paidByUid}
                  onChange={(e) => setPaidByUid(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {activeMembers.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || extracting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F1E3D] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Submitting Bill...' : 'Confirm & Submit Bill Split'}
          </button>
        </form>

        {/* Right: Live Split Breakdown Preview */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Split Breakdown</h3>
                <p className="text-xs text-slate-500">
                  Across {activeMembers.length} active group members
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSplitType('equal')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    splitType === 'equal' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Equal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const init: Record<string, string> = {};
                    equalResult.splits.forEach((s) => {
                      init[s.uid] = String(s.shareAmount);
                    });
                    setCustomShares(init);
                    setSplitType('unequal');
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    splitType === 'unequal' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Custom
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#0F1E3D] text-white flex items-center justify-between">
              <div>
                <p className="text-xs text-blue-200">Per Person Share</p>
                <p className="text-2xl font-bold font-mono-num">
                  {formatINR(splitType === 'equal' ? equalResult.perPersonShare : 0)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-blue-200">Bill Total</p>
                <p className="text-lg font-bold font-mono-num">{formatINR(totalAmount)}</p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {activeSplits.map((split) => (
                <div key={split.uid} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{split.name}</p>
                    {paymentMode === 'personal_paid' && split.uid !== paidByUid && totalAmount > 0 && (
                      <p className="text-[11px] text-amber-700">
                        Owes {activeMembers.find((m) => m.uid === paidByUid)?.fullName || 'payer'}
                      </p>
                    )}
                  </div>
                  {splitType === 'equal' ? (
                    <span className="text-sm font-bold font-mono-num text-slate-900">
                      {formatINR(split.shareAmount)}
                    </span>
                  ) : (
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={customShares[split.uid] ?? ''}
                      onChange={(e) => setCustomShares({ ...customShares, [split.uid]: e.target.value })}
                      className="w-24 px-2.5 py-1 text-sm text-right border border-slate-200 rounded-lg font-mono-num"
                    />
                  )}
                </div>
              ))}
            </div>

            {splitType === 'unequal' && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Allocated Total</span>
                <span
                  className={`font-mono-num font-bold ${
                    Math.abs(customTotalSum - totalAmount) <= 0.5 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {formatINR(customTotalSum)} / {formatINR(totalAmount)}
                </span>
              </div>
            )}
          </div>

          {/* Settlements for Personally Paid Bills */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Personal Expense Settlements</h3>
              <ArrowRightLeft className="w-4 h-4 text-slate-400" />
            </div>
            {settlements.length === 0 ? (
              <p className="text-xs text-slate-500">
                When a personally paid bill is approved, member reimbursements appear here.
              </p>
            ) : (
              <div className="space-y-3">
                {settlements.map((st) => {
                  const canMarkPaid = st.fromUid === currentUser.uid && st.status === 'owed';
                  const canConfirm = (st.toUid === currentUser.uid || isAdmin) && st.status !== 'settled';
                  const payer = members.find((m) => m.uid === st.toUid);
                  return (
                    <div key={st.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {st.fromName} owes {st.toName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{st.billDescription}</p>
                        </div>
                        <span className="text-sm font-bold font-mono-num text-slate-900 shrink-0">
                          {formatINR(st.amount)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <span
                          className={`font-medium ${
                            st.status === 'settled'
                              ? 'text-emerald-700'
                              : st.status === 'marked_paid'
                                ? 'text-blue-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {st.status === 'settled'
                            ? 'Settled'
                            : st.status === 'marked_paid'
                              ? `Paid (Ref: ${st.transactionRefId})`
                              : 'Owed'}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {canMarkPaid && (
                            <UPIPaymentButton
                              amount={st.amount}
                              compact
                              onClick={() =>
                                setUpiTarget({
                                  groupId: group.id,
                                  memberId: currentUser.uid,
                                  memberName: currentUser.fullName,
                                  studentId: currentUser.studentId || '',
                                  targetType: 'settlement',
                                  contributionId: st.id,
                                  cycleTitle: st.billDescription,
                                  amount: st.amount,
                                  receiverUid: st.toUid,
                                  receiverName: st.toName,
                                  receiverUpiId: payer?.upiId || '',
                                  fallbackQrUrl: payer?.qrImageUrl || '',
                                  paymentDescription: `SETTLE_${st.billDescription.slice(0, 24)}`,
                                  accountStatus: 'active',
                                })
                              }
                            />
                          )}
                          {canMarkPaid && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingSettlementId(payingSettlementId === st.id ? null : st.id);
                                setSettlementRef('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F1E3D] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                          {canConfirm && (
                            <button
                              type="button"
                              onClick={() =>
                                confirmSettlement({
                                  groupId: group.id,
                                  actorUid: currentUser.uid,
                                  actorName: currentUser.fullName,
                                  settlement: st,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Confirm Settled
                            </button>
                          )}
                        </div>
                      </div>
                      {payingSettlementId === st.id && (
                        <div className="flex items-center gap-2 pt-2">
                          <input
                            type="text"
                            value={settlementRef}
                            onChange={(e) => setSettlementRef(e.target.value)}
                            placeholder="Enter UPI Ref ID"
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await markSettlementPaid({
                                  groupId: group.id,
                                  settlement: st,
                                  transactionRefId: settlementRef,
                                });
                                setPayingSettlementId(null);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Failed to update settlement.');
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Submit
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Uploaded Bills Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Uploaded Bills &amp; Approvals</h3>
          <span className="text-xs text-slate-500">{bills.length} total bills</span>
        </div>
        {bills.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">No bills uploaded yet</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {bills.map((bill) => (
              <div key={bill.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900">{bill.merchantName}</h4>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-600">{bill.billDate}</span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-600">
                      {bill.paymentMode === 'group_fund' ? 'Group Fund' : `Paid by ${bill.paidByName}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{bill.description}</p>
                  <p className="text-[11px] text-slate-500">
                    Submitted by {bill.submittedByName} · {formatINR(bill.perPersonShare)}/person across {bill.activeMemberCount} friends
                    {bill.fileUrl && (
                      <>
                        {' · '}
                        <a
                          href={bill.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-700 underline font-medium"
                        >
                          View Receipt
                        </a>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right mr-2">
                    <p className="text-base font-bold font-mono-num text-slate-900">{formatINR(bill.totalAmount)}</p>
                    <p
                      className={`text-xs font-medium ${
                        bill.status === 'approved'
                          ? 'text-emerald-700'
                          : bill.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {bill.status === 'approved'
                        ? 'Approved'
                        : bill.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending Approval'}
                    </p>
                  </div>

                  {isAdmin && bill.status === 'pending_approval' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewBill(bill, true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewBill(bill, false)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Capture Bill Photo</h3>
              <button type="button" onClick={closeCamera} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black aspect-video">
              <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
            </div>
            <div className="p-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeCamera}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={capturePhoto}
                className="px-4 py-2 rounded-xl bg-[#0F1E3D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Capture &amp; Extract
              </button>
            </div>
          </div>
        </div>
      )}

      {upiTarget && (
        <UPIPaymentModal
          target={upiTarget}
          onClose={() => setUpiTarget(null)}
          onSuccessMessage={(msg) => setSuccessMsg(msg)}
        />
      )}
    </div>
  );
};
