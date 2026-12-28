// src/components/wallet/InternalTransferModal.tsx

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { postRequest, ENDPOINTS, API_BASE } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { PinModal, Toast, TransactionModal, LoadingSpinner } from '@/components/ui-custom';
import { usePlans, toBanks } from '@/hooks/usePlans';
import { Search, User, CheckCircle2, Users, Plus, X, Landmark } from 'lucide-react';

interface FoundUser {
  email: string;
  name: string;
  image: string;
}

const normalizeGmailLocalPart = (value: string): string => {
  const withoutDomain = value.trim().split('@', 1)[0] ?? '';
  return withoutDomain.replace(/\s+/g, '').toLowerCase();
};

const resolveRecipientImage = (image: unknown): string => {
  if (typeof image !== 'string' || !image.trim()) return '';
  const path = image.trim();
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const base = (API_BASE || '').replace(/\/+$/, '');
  if (!base) return path;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
};

interface InternalTransferModalProps {
  isOpen?: boolean;
  open?: boolean;
  onClose: () => void;
}

export function InternalTransferModal({ isOpen, open, onClose }: InternalTransferModalProps) {
  const isVisible = isOpen ?? open ?? false;
  const { user } = useAuth();
  const { plans: livePlans, unavailable: banksUnavailable } = usePlans();
  const banks = useMemo(() => toBanks(livePlans.banks), [livePlans.banks]);

  const [transferData, setTransferData] = useState({
    recipient: '',
    amount: ''
  });
  const [recipientMode, setRecipientMode] = useState<'email' | 'username'>('email');
  const [foundUser, setFoundUser] = useState<FoundUser | null>(null);
  const [transferError, setTransferError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [isFormVisible, setIsFormVisible] = useState(true);

  // Account-number recipients (10 digits): verified by bank lookup.
  const isAccountNumber = /^\d{10}$/.test(transferData.recipient.trim());
  const recipientEmail = isAccountNumber ? '' : `${normalizeGmailLocalPart(transferData.recipient)}@gmail.com`;
  const [bankCode, setBankCode] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [verifyingBank, setVerifyingBank] = useState(false);

  // Group payment state (mirrors Airtime/Data flow)
  const [isGroupPayment, setIsGroupPayment] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [inviteMembers, setInviteMembers] = useState<string[]>(['']);

  // Unified Custom PIN Modal & Toast Hooks
  const { showPinModal, PinComponent, message } = PinModal();
  const { ToastComponent, showToast } = Toast();

  const [pinValue, setPinValue] = useState<any>({});
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [txStatus, setTxStatus] = useState<boolean | null>(null);
  const [toastMessage, setToastMessage] = useState('');

  const resetTransferState = () => {
    setTransferData({ recipient: '', amount: '' });
    setRecipientMode('email');
    setFoundUser(null);
    setTransferError('');
    setIsFormVisible(true);
    setBankCode('');
    setBankAccountName('');
    setIsGroupPayment(false);
    setGroupName('');
    setGroupDescription('');
    setInviteMembers(['']);
  };

  const handleClose = () => {
    resetTransferState();
    onClose();
  };

  // Listen for PIN verification transaction responses
  useEffect(() => {
    if (message) {
      setIsTxModalOpen(true);
      if (message?.success) {
        showToast(message?.message || 'Transaction successful');
        setToastMessage(message?.message || 'Transaction successful');
        setTxStatus(true);
        resetTransferState();
      } else {
        setToastMessage(message?.message || 'Transaction failed');
        setTxStatus(false);
        setIsFormVisible(true);
      }
    }
  }, [message, showToast]);

  // Recipient lookup uses the canonical full Gmail address, while the input
  // displays only the local part. Stale responses are ignored when the user
  // changes the recipient or closes the modal.
  useEffect(() => {
    let stale = false;
    if (!isVisible || recipientMode !== 'email' || isAccountNumber) {
      setFoundUser(null);
      setLookingUp(false);
      return () => { stale = true; };
    }

    const localPart = normalizeGmailLocalPart(transferData.recipient);
    if (localPart.length < 3 || !/^[a-z0-9.]+$/i.test(localPart)) {
      setFoundUser(null);
      setLookingUp(false);
      setTransferError('');
      return () => { stale = true; };
    }

    const email = `${localPart}@gmail.com`;
    if (email === user?.email?.trim().toLowerCase()) {
      setFoundUser(null);
      setLookingUp(false);
      setTransferError('Cannot transfer to self');
      return () => { stale = true; };
    }

    setTransferError('');
    const timer = window.setTimeout(async () => {
      setLookingUp(true);
      try {
        const response = await postRequest(ENDPOINTS.user_lookup, { email });
        if (stale) return;
        const result = response?.data && typeof response.data === 'object'
          ? response.data
          : response;
        if (result?.found) {
          setFoundUser({
            email: typeof result.email === 'string' ? result.email : email,
            name: typeof result.name === 'string' ? result.name : email,
            image: resolveRecipientImage(
              result.image ?? result.profile_picture ?? result.profile_image ?? result.avatar,
            ),
          });
        } else {
          setFoundUser(null);
        }
      } catch (error) {
        if (!stale) {
          console.warn('Internal transfer recipient lookup failed:', error);
          setFoundUser(null);
        }
      } finally {
        if (!stale) setLookingUp(false);
      }
    }, 450);

    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [recipientEmail, recipientMode, isAccountNumber, user?.email, isVisible, transferData.recipient]);

  // Bank verification for 10-digit account-number recipients.
  useEffect(() => {
    if (!isVisible) return;
    if (!isAccountNumber || !bankCode) {
      setBankAccountName('');
      return;
    }
    let stale = false;
    setVerifyingBank(true);
    setTransferError('');
    const timer = setTimeout(async () => {
      try {
        const res: any = await postRequest(ENDPOINTS.verify_account_name, {
          account_number: transferData.recipient.trim(),
          bank_code: bankCode,
        });
        if (stale) return;
        if (res?.success && res?.data?.accountName) {
          setBankAccountName(res.data.accountName);
        } else {
          setBankAccountName('');
          setTransferError(res?.message || res?.error || 'Unable to verify account details');
        }
      } catch (error) {
        if (!stale) {
          console.log(error);
          setBankAccountName('');
          setTransferError('Verification failed due to a network error.');
        }
      } finally {
        if (!stale) setVerifyingBank(false);
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [transferData.recipient, bankCode, isAccountNumber, isVisible]);

  const recipientVerified = isAccountNumber ? !!bankAccountName : !!foundUser;

  const handleStartTransfer = () => {
    if (!transferData.amount || !recipientVerified) return;
    if (isGroupPayment) {
      if (!groupName) {
        setTransferError('Please enter a group name');
        return;
      }
      const memberEmails = inviteMembers.filter(e => e.trim());
      if (memberEmails.length === 0) {
        setTransferError('Please add at least one member to invite');
        return;
      }
      setPinValue({
        name: groupName,
        description: groupDescription,
        service_type: 'transfer',
        sub_number: isAccountNumber ? transferData.recipient.trim() : recipientEmail,
        target_amount: Number(transferData.amount),
        invite_members: memberEmails.join(','),
        recipient_name: isAccountNumber ? bankAccountName : foundUser!.name,
        // Bank fields ride the generic plan slots (transfer groups have no
        // catalogue plan); completion maps them back explicitly.
        ...(isAccountNumber ? { plan: bankCode, plan_type: bankAccountName } : {}),
      });
    } else if (isAccountNumber) {
      setPinValue({
        account_name: bankAccountName,
        account_number: transferData.recipient.trim(),
        bank_code: bankCode,
        bank_name: banks.find((b) => b.code === bankCode)?.name || '',
        amount: transferData.amount,
      });
    } else {
      setPinValue({
        email: recipientEmail,
        amount: Number(transferData.amount),
        recipient_name: foundUser!.name,
      });
    }
    setIsFormVisible(false);
    showPinModal();
  };

  if (!isVisible) return null;

  return (
    <>
      {/* Transfer Form Modal */}
      {isFormVisible && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center overflow-y-auto p-4 backdrop-blur-xl bg-slate-950/40">
          <div className="absolute inset-0" onClick={handleClose} />
          <div className="relative my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl animate-in zoom-in-95 dark:border-white/10 dark:bg-slate-900 sm:rounded-[3rem] sm:p-10">
            <header className="mb-10 text-center">
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Send Money</h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">BlueSea Instant Transfer</p>
            </header>
            <div className="space-y-8">
              <div className="animate-in slide-in-from-bottom-8 duration-500 space-y-6">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode('email');
                        setTransferData((current) => ({ ...current, recipient: isAccountNumber ? '' : normalizeGmailLocalPart(current.recipient) }));
                        setFoundUser(null);
                        setTransferError('');
                      }}
                      className={`rounded-xl px-3 py-3 text-xs font-black transition-colors ${recipientMode === 'email' ? 'bg-white text-sky-600 shadow-sm dark:bg-slate-700 dark:text-sky-300' : 'text-slate-500'}`}
                    >
                      Gmail address
                    </button>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Username transfers are coming soon"
                      className="flex cursor-not-allowed items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-black text-slate-400 opacity-70"
                    >
                      Username <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[9px] uppercase dark:bg-slate-600">Coming soon</span>
                    </button>
                  </div>
                  <div className="relative group">
                    <label className="absolute left-6 top-4 z-10 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      {isAccountNumber ? 'Recipient account number' : 'Recipient Gmail address'}
                    </label>
                    <input
                      inputMode={isAccountNumber ? 'numeric' : 'email'}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-label={isAccountNumber ? 'Recipient bank account number' : 'Recipient Gmail username'}
                      placeholder={isAccountNumber ? '10-digit account number' : 'Enter Gmail username'}
                      className={`w-full rounded-[2rem] border border-slate-100 bg-slate-50 pb-6 pl-6 pt-12 text-lg font-black text-slate-900 shadow-inner outline-none focus:ring-2 focus:ring-sky-500 dark:border-white/5 dark:bg-slate-800 dark:text-white ${isAccountNumber ? 'pr-14' : 'pr-36'}`}
                      value={transferData.recipient}
                      onChange={(e) => {
                        const nextValue = e.target.value;
                        const normalized = /^\d{0,10}$/.test(nextValue.trim()) && nextValue.trim().length >= 7
                          ? nextValue.trim()
                          : normalizeGmailLocalPart(nextValue);
                        setTransferData((current) => ({ ...current, recipient: normalized }));
                        setFoundUser(null);
                        setTransferError('');
                      }}
                    />
                    {!isAccountNumber && (
                      <span className="pointer-events-none absolute bottom-8 right-14 text-sm font-bold text-slate-400">@gmail.com</span>
                    )}
                    <Search className="absolute bottom-8 right-6 h-5 w-5 text-slate-300 transition-colors group-focus-within:text-sky-500" />
                  </div>
                </div>
                <div className="relative group">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 absolute left-8 top-4 z-10">Amount (₦)</label>
                  <input
                    type="number"
                    placeholder="0.00"
                    className="w-full pl-8 pr-8 pt-12 pb-6 rounded-[2rem] border border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-800 focus:ring-2 focus:ring-sky-500 outline-none text-4xl font-black text-slate-900 dark:text-white shadow-inner"
                    value={transferData.amount}
                    onChange={(e) => setTransferData({ ...transferData, amount: e.target.value })}
                  />
                </div>
                {foundUser && (
                  <div className="p-5 bg-sky-500/5 border border-sky-500/20 rounded-[2rem] flex items-center gap-5 animate-in zoom-in-95">
                    <div className="h-16 w-16 bg-white dark:bg-slate-800 rounded-2xl flex items-center justify-center shadow-md overflow-hidden border border-sky-500/20">
                      {foundUser.image ? (
                        <img src={foundUser.image} alt={`${foundUser.name} profile`} className="h-full w-full object-cover" onError={() => setFoundUser((current) => current ? { ...current, image: '' } : current)} />
                      ) : (
                        <User className="w-7 h-7 text-sky-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-slate-800 dark:text-slate-200 truncate text-lg tracking-tight">{foundUser.name}</h4>
                        <CheckCircle2 className="w-4 h-4 text-sky-500" />
                      </div>
                      <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">{foundUser.email}</p>
                    </div>
                  </div>
                )}
                {lookingUp && (
                  <div className="p-6 bg-slate-50 dark:bg-slate-800 rounded-[2rem] text-center">
                    <LoadingSpinner size="sm" text="Searching for Gmail account..." />
                  </div>
                )}
                {isAccountNumber && (
                  <div className="space-y-4">
                    <div className="relative">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 absolute left-8 top-4 z-10">Destination Bank</label>
                      <select
                        className="w-full pl-8 pr-8 pt-12 pb-6 rounded-[2rem] border border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-800 focus:ring-2 focus:ring-sky-500 outline-none text-slate-900 dark:text-white font-bold appearance-none"
                        value={bankCode}
                        onChange={(e) => setBankCode(e.target.value)}
                      >
                        <option value="">
                          {banks.length === 0
                            ? (banksUnavailable ? 'Banks unavailable — check connection' : 'Loading banks…')
                            : 'Select bank'}
                        </option>
                        {banks.map((b) => (
                          <option key={b.code} value={b.code}>{b.name}</option>
                        ))}
                      </select>
                    </div>
                    {verifyingBank && (
                      <div className="p-6 bg-slate-50 dark:bg-slate-800 rounded-[2rem] text-center">
                        <LoadingSpinner size="sm" text="Verifying account..." />
                      </div>
                    )}
                    {bankAccountName && (
                      <div className="p-5 bg-sky-500/5 border border-sky-500/20 rounded-[2rem] flex items-center gap-5">
                        <div className="h-16 w-16 bg-white dark:bg-slate-800 rounded-2xl flex items-center justify-center shadow-md border border-sky-500/20 overflow-hidden">
                          {banks.find((b) => b.code === bankCode)?.logo ? (
                            <img src={banks.find((b) => b.code === bankCode)?.logo} alt="" className="w-full h-full object-contain" />
                          ) : (
                            <Landmark className="w-7 h-7 text-sky-500" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="font-black text-slate-800 dark:text-slate-200 truncate text-lg tracking-tight">{bankAccountName}</h4>
                            <CheckCircle2 className="w-4 h-4 text-sky-500" />
                          </div>
                          <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">{transferData.recipient.trim()}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Group Payment Toggle (mirrors Airtime/Data flow) */}
                <div className="flex items-center justify-between p-5 bg-slate-50 dark:bg-slate-800 rounded-[2rem]">
                  <div className="flex items-center gap-3">
                    <Users className="w-5 h-5 text-sky-500" />
                    <div>
                      <p className="font-black text-slate-800 dark:text-white text-sm">Group Payment</p>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Split with friends & family</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsGroupPayment(!isGroupPayment)}
                    className={`w-12 h-6 rounded-full transition-colors ${
                      isGroupPayment ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"
                    }`}
                  >
                    <div className={`w-5 h-5 bg-white rounded-full transition-transform ${
                      isGroupPayment ? "translate-x-6" : "translate-x-0.5"
                    }`} />
                  </button>
                </div>

                {isGroupPayment && (
                  <div className="space-y-4 p-5 bg-slate-50 dark:bg-slate-800 rounded-[2rem]">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Group Name</label>
                      <input
                        placeholder="e.g., Family Transfer"
                        className="w-full px-6 py-4 rounded-[1.5rem] border border-slate-100 dark:border-white/5 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-sky-500 outline-none text-slate-900 dark:text-white font-bold"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Group Description</label>
                      <input
                        placeholder="Enter a description for the payment"
                        className="w-full px-6 py-4 rounded-[1.5rem] border border-slate-100 dark:border-white/5 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-sky-500 outline-none text-slate-900 dark:text-white font-bold"
                        value={groupDescription}
                        onChange={(e) => setGroupDescription(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Invite Members (Email addresses)</label>
                      {inviteMembers.map((email, index) => (
                        <div key={index} className="flex gap-2">
                          <input
                            placeholder="Enter email address"
                            className="flex-1 px-6 py-4 rounded-[1.5rem] border border-slate-100 dark:border-white/5 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-sky-500 outline-none text-slate-900 dark:text-white font-bold"
                            value={email}
                            onChange={(e) => {
                              const newMembers = [...inviteMembers];
                              newMembers[index] = e.target.value;
                              setInviteMembers(newMembers);
                            }}
                          />
                          {inviteMembers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newMembers = inviteMembers.filter((_, i) => i !== index);
                                setInviteMembers(newMembers);
                              }}
                              className="p-2 text-red-500"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setInviteMembers([...inviteMembers, ''])}
                        className="text-sm text-sky-500 flex items-center gap-1 font-bold"
                      >
                        <Plus className="w-4 h-4" /> Add another
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {transferError && (
                <p className="text-red-500 text-[10px] font-black text-center px-8 uppercase tracking-widest animate-pulse">
                  {transferError}
                </p>
              )}
              <div className="flex flex-col gap-4 pt-6">
                <Button 
                  className="w-full bg-sky-500 hover:bg-sky-600 text-white rounded-[1.5rem] h-16 text-lg font-black shadow-xl shadow-sky-500/20 active:scale-95 transition-all"
                  disabled={!transferData.amount || !recipientVerified || (isAccountNumber && !bankCode)}
                  onClick={handleStartTransfer}
                >
                  Proceed to Transfer
                </Button>
                <button 
                  onClick={handleClose} 
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-[10px] font-black uppercase tracking-[0.3em] py-3 transition-colors"
                >
                  Cancel Transfer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Status Modal */}
      {isTxModalOpen && (
        <div className="fixed inset-0 z-[10010] flex items-center justify-center p-4 backdrop-blur-md bg-slate-950/60">
          <TransactionModal 
            isSuccess={txStatus} 
            onClose={() => {
              setIsTxModalOpen(false);
              onClose();
            }} 
            toastMessage={toastMessage} 
          />
        </div>
      )}

      <ToastComponent />

      {/* PIN Verification Modal */}
      <PinComponent 
        type={isGroupPayment ? "group-transfer" : (isAccountNumber ? "withdrawal" : "internal_transfer")} 
        value={pinValue} 
      />
    </>
  );
}