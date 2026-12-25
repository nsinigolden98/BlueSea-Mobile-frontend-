import { useState, useEffect, useRef } from 'react';
import { Sidebar, Header, Toast, Loader, useConfirm } from '@/components/ui-custom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getRequest, postRequest, patchRequest, ENDPOINTS } from '@/types';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { 
  Plus, 
  Copy, 
  CheckCircle2, 
  Loader2,
  Users,
  Trash2,
  LogOut,
  ArrowLeft,
  Clock,
  UserPlus,
  Phone,
  Edit,
  CreditCard,
  Fingerprint
} from 'lucide-react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { API_BASE } from '@/types';
import { useAuth } from '@/context/AuthContext';
import {makeTransactionPin} from '@/lib/security/pinEncryption';
import { biometricPaymentActive, getBiometricToken, setBiometricToken, setBiometricFlag } from '@/lib/security/biometrics';

interface GroupMember {
  id: string;
  email: string;
  name: string;
  role: string;
  payment_status: string;
  locked_amount: number;
  paid_amount: number;
  joined_at: string;
  profile_picture?: string;
}

interface Group {
  id: string;
  name: string;
  description: string;
  service_type: string;
  target_amount: number;
  current_amount: number;
  status: string;
  my_role: string;
  my_payment_status: string;
  member_count: number;
  paid_members: number;
  pending_members: number;
  join_code: string;
  created_at: string;
  sub_number: string;
  plan: string;
  plan_type: string;
  invite_members: string;
  members?: GroupMember[];
}

export function GroupPayment() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [groupDetails, setGroupDetails] = useState<Group | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const { showToast, ToastComponent } = Toast();
  const { LoaderComponent, showLoader, hideLoader } = Loader();
  const { confirm, ConfirmComponent: ConfirmDialog } = useConfirm();
  const { user } = useAuth();
  const [pin, setPin] = useState({
      current_pin:['', '','',''],
    });
  const [pinPay, setPinPay] = useState({
      payment_pin:['', '','',''],
    });
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [addMemberEmail, setAddMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [showEditSubNumber, setShowEditSubNumber] = useState(false);
  const [editSubNumber, setEditSubNumber] = useState('');
  const [editingSubNumber, setEditingSubNumber] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'choose' | 'pin'>('choose');
  const [paymentStatusUncertain, setPaymentStatusUncertain] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const paymentInFlightRef = useRef(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'failed' | 'canceled'>('pending');

  useEffect(() => {
    setPaymentStatusUncertain(false);
  }, [selectedGroup?.id]);

  const progressPercentage = selectedGroup ? (selectedGroup.current_amount / selectedGroup.target_amount) * 100 : 0;
  const isProgressComplete = progressPercentage >= 100;
    
  const Pin = useRef<HTMLInputElement>(null);
 const handlePinChange = (
     type: 'current_pin',
     index: number,
     value: string
   ) => {
     if (value.length > 1) return;
     
     const newPins = { ...pin};
     newPins[type][index] = value;
     setPin(newPins);
 
     if (value.length === 1 && index < 3) {
       const input = document.getElementById(`${type}${index + 1}`) as HTMLInputElement;
       if (input) {
         input.focus();
       };
     };
   };
 
   const handleKeyDown = (
     type: 'current_pin',
     index: number,
     e: React.KeyboardEvent
   ) => {
     if (e.key === 'Backspace' && !pin[type][index] && index > 0) {
       const newPins = { ...pin};
       newPins[type][index] = '';
       setPin(newPins);
        const input = document.getElementById(`${type}${index - 1}`) as HTMLInputElement
       if (input) {
         input.focus();
       };
     };
   };

   const handlePaymentPinChange = (
     type: 'payment_pin',
     index: number,
     value: string
   ) => {
     if (value.length > 1) return;
     
     const newPins = { ...pinPay};
     newPins[type][index] = value;
     setPinPay(newPins);
 
     if (value.length === 1 && index < 3) {
       const input = document.getElementById(`${type}${index + 1}`) as HTMLInputElement;
       if (input) {
         input.focus();
       };
     };
   };
 
   const handlePaymentPinKeyDown = (
     type: 'payment_pin',
     index: number,
     e: React.KeyboardEvent
   ) => {
     if (e.key === 'Backspace' && !pinPay[type][index] && index > 0) {
       const newPins = { ...pinPay};
       newPins[type][index] = '';
       setPinPay(newPins);
        const input = document.getElementById(`${type}${index - 1}`) as HTMLInputElement
       if (input) {
         input.focus();
       };
     };
   };
 
 
  
  const fetchGroups = async () => {
    try {
      const response = await getRequest(ENDPOINTS.my_groups);
      console.log(response);
      if (response?.groups) {
        setGroups(response.groups);
      }
    } catch (err) {
      console.log(err);
      showToast('Failed to fetch groups');
    } finally {
      setLoading(false);
    };
  };

  useEffect(() => {
    fetchGroups();
  },[]);

  useEffect(() => {
    if (selectedGroup?.id) {
      fetchGroupDetails(selectedGroup.id);
    }
  }, [selectedGroup?.id]);

  const fetchGroupDetails = async (groupId: string) => {

    setDetailsLoading(true);
    try {
      const response = await getRequest(ENDPOINTS.group_detail(groupId));
      console.log(response);
      if (response?.group) {
        setGroupDetails(response.group);
      }
    } catch (err) {
      console.log(err);
      showToast('Failed to fetch group details');
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleJoinGroup = async () => {
    if (!joinCode.trim()) {
      showToast('Please enter a join code');
      return;
    }
    if (pin.current_pin.join('').length !== 4) {
      showToast('Incomplete Pin');
      return;
    };
    showLoader()
    setJoining(true);
    try {
      const response = await postRequest(ENDPOINTS.join_group, {
        transaction_pin: makeTransactionPin(pin.current_pin.join('')),
        join_code: joinCode.trim()
      });
      if (response?.success) {
        showToast(response.message || 'Successfully joined group!');
        setShowJoinModal(false);
        setJoinCode('');
        fetchGroups();
        setPin({current_pin: ['','','','']})
      } else {
        showToast(response?.error || 'Invalid join code');
      }
    } catch (err) {
      console.log(err)
      showToast('Failed to join group');
    } finally {
      hideLoader();
      setJoining(false);
    }
  };

  const copyJoinCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleLeaveGroup = async (groupId: string) => {
    const confirmed = await confirm({
      title: 'Leave Group',
      message: 'Are you sure you want to leave this group payment? This action cannot be undone.',
      confirmText: 'Leave',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    
    if (!confirmed) return;

    try {
      const response = await postRequest(ENDPOINTS.leave_group, { group_id: groupId });
      if (response?.success) {
        showToast('Successfully left the group');
        fetchGroups();
        setSelectedGroup(null);
      } else {
        showToast(response?.error || 'Failed to leave group');
      }
    } catch (err) {
      console.log(err)
      showToast('Failed to leave group');
    }
  };

  const handleCancelGroup = async (groupId: string) => {
    const confirmed = await confirm({
      title: 'Delete Auto Top-Up',
      message: 'Are you sure you want to delete this group payment? This action cannot be undone.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    
    if (!confirmed) return;

    showLoader()
    
    try {
      const response = await postRequest(ENDPOINTS.cancel_group, { group_id: groupId });
      if (response?.success) {
        showToast('Group payment canceled');
        fetchGroups();
        setSelectedGroup(null);
      } else {
        showToast(response?.error || 'Failed to cancel group');
      }
    } catch (err) {
      console.log(err);
      showToast('Failed to cancel group');
    }
    finally {
      hideLoader();
    }
  };

  const handleAddMember = async () => {
    if (!addMemberEmail.trim()) {
      showToast('Please enter an email address');
      return;
    }
    setAddingMember(true);
    try {
      const response = await postRequest(ENDPOINTS.add_to_group, {
        group_id: groupDetails?.id,
        user_email: addMemberEmail.trim(),
        role: 'member'
      });
      if (response?.success) {
        showToast(response.message || 'Member added successfully');
        setShowAddMemberModal(false);
        setAddMemberEmail('');
      } else {
        showToast(response?.error || 'Failed to add member');
      }
    } catch (err) {
      console.log(err);
      showToast('Failed to add member');
    } finally {
      setAddingMember(false);
    }
  };

  const handleEditSubNumber = async () => {
    if (!editSubNumber.trim()) {
      showToast('Please enter a phone/account number');
      return;
    }
    setEditingSubNumber(true);
    showLoader();
    try {
      const response = await patchRequest(ENDPOINTS.update_group(groupDetails!.id), {
        sub_number: editSubNumber.trim()
      });
      if (response?.success) {
        showToast('Sub number updated successfully');
        setShowEditSubNumber(false);
        fetchGroupDetails(groupDetails!.id);
      } else {
        showToast(response?.error || 'Failed to update sub number');
      }
    } catch (err) {
      console.log(err);
      showToast('Failed to update sub number');
    } finally {
      hideLoader();
      setEditingSubNumber(false);
    }
  };

  const submitGroupPayment = async (biometricToken = '') => {
    let service_detail = {};
    if (selectedGroup?.service_type === 'airtime') {
      service_detail = { phone_number: selectedGroup.sub_number, network: selectedGroup?.plan };
    } else if (selectedGroup?.service_type === 'data') {
      service_detail = { network: selectedGroup?.plan_type, phone_number: selectedGroup.sub_number, plan_id: selectedGroup?.plan };
    } else if (selectedGroup?.service_type === 'electricity') {
      service_detail = { billersCode: selectedGroup?.sub_number, disco: selectedGroup?.plan, meter_type: selectedGroup?.plan_type, phone_number: user?.phone };
    } else if (selectedGroup?.service_type === 'transfer') {
      service_detail = { recipient_email: selectedGroup?.sub_number, bank_code: selectedGroup?.plan, account_name: selectedGroup?.plan_type };
    } else if (selectedGroup?.service_type === 'withdrawal') {
      service_detail = { account_number: selectedGroup?.sub_number, bank_code: selectedGroup?.plan, account_name: selectedGroup?.plan_type };
    } else {
      service_detail = { plan_id: selectedGroup?.plan, billersCode: selectedGroup?.sub_number, phone_number: user?.phone };
    }

    const confirmation = biometricToken
      ? { biometric_token: biometricToken }
      : { transaction_pin: makeTransactionPin(pinPay.payment_pin.join('')) };

    const response = await postRequest(ENDPOINTS.group_payment, {
      ...confirmation,
      group_id: selectedGroup?.id,
      payment_type: selectedGroup?.service_type,
      total_amount: selectedGroup?.target_amount,
      service_details: service_detail,
    });

    if (response?.success === true || response?.state === true) {
      showToast('Payment completed successfully!');
      setShowPaymentModal(false);
      setPinPay({ payment_pin: ['', '', '', ''] });
      fetchGroups();
      setSelectedGroup(null);
      return true;
    }

    const failureMessage = response?.error || response?.detail || response?.message || 'Payment status could not be confirmed. Check your transaction history before trying again.';
    if (biometricToken && /fingerprint.*(expired|invalid|revoked)|biometric.*(expired|invalid|revoked|unauthori[sz]ed)|token.*(expired|invalid|revoked)/i.test(String(failureMessage))) {
      setPaymentMethod('pin');
      setBiometricFlag('biometricEnabled', false);
      setBiometricFlag('biometricPaymentEnabled', false);
      try {
        await setBiometricToken('');
      } catch (storageError) {
        console.error('Could not clear rejected group-payment fingerprint token:', storageError);
      }
      showToast('Fingerprint authorization is no longer valid. Use your transaction PIN for this payment and re-enroll fingerprint payments in Settings.');
      return false;
    }

    const isDefinitiveFailure = response?.success === false || response?.state === false || Boolean(response?.error || response?.detail);
    if (!isDefinitiveFailure) {
      setPaymentStatusUncertain(true);
      showToast('Payment status could not be confirmed. Check your transaction history before attempting another payment.');
      return false;
    }

    showToast(failureMessage);
    return false;
  };

  const handleCompletePayment = async () => {
    if (pinPay.payment_pin.join('').length !== 4) {
      showToast('Please enter your 4-digit transaction PIN, or use fingerprint confirmation.');
      return;
    }
    if (processingPayment || paymentInFlightRef.current) return;

    paymentInFlightRef.current = true;
    setProcessingPayment(true);
    showLoader();
    try {
      await submitGroupPayment();
    } catch (error) {
      console.error('Group payment failed:', error);
      setPaymentStatusUncertain(true);
      showToast('Payment status could not be confirmed. Check your transaction history before attempting another payment.');
    } finally {
      hideLoader();
      paymentInFlightRef.current = false;
      setProcessingPayment(false);
    }
  };

  const handleFingerprintGroupPayment = async () => {
    if (!biometricPaymentActive() || processingPayment || paymentInFlightRef.current) return;
    paymentInFlightRef.current = true;
    setProcessingPayment(true);
    showLoader();
    let biometricConfirmed = false;
    try {
      // The secure credential read displays the native fingerprint prompt.
      const token = await getBiometricToken();
      if (!token) {
        setPaymentMethod('pin');
        showToast('Fingerprint confirmation was cancelled or unavailable. Enter your transaction PIN instead.');
        return;
      }

      biometricConfirmed = true;
      await submitGroupPayment(token);
    } catch (error) {
      console.error('Fingerprint group payment failed:', error);
      if (biometricConfirmed) {
        setPaymentStatusUncertain(true);
        showToast('Payment status could not be confirmed. Check your transaction history before attempting another payment.');
      } else {
        setPaymentMethod('pin');
        showToast('Fingerprint confirmation was cancelled or unavailable. Enter your transaction PIN instead.');
      }
    } finally {
      hideLoader();
      paymentInFlightRef.current = false;
      setProcessingPayment(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400';
      case 'partial':
        return 'bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400';
      case 'failed':
      case 'canceled':
        return 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400';
      default:
        return 'bg-sky-100 text-sky-600 dark:bg-sky-900/30 dark:text-sky-400';
    }
  };

  const getPaymentStatusColor = (status: string) => {
    switch (status) {
      case 'paid':
        return 'text-green-500';
      case 'locked':
        return 'text-yellow-500';
      case 'failed':
        return 'text-red-500';
      default:
        return 'text-slate-500';
    }
  };

  const formatStatus = (status: string) => {
    return status
    // return status.charAt(0).toUpperCase() + status.slice(1);
  };

  if (selectedGroup) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex">
        <div className="flex-1 flex flex-col min-w-0">
          <header className="flex items-center px-4 py-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
            <button 
              onClick={() => {
                setSelectedGroup(null);
                setGroupDetails(null);
              }}
              className="p-2 -ml-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
            </button>
            <div className="ml-2">
              <h1 className="text-xl font-bold text-slate-800 dark:text-white">{selectedGroup.name}</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">Group Payment Details</p>
            </div>
          </header>

          <main className="flex-1 p-4 md:p-6 overflow-y-auto">
            {detailsLoading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
              </div>
            ) : groupDetails ? (
              <div className="max-w-2xl mx-auto space-y-6">
                {/* Status Card */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6">
                  <div className="flex items-center justify-between mb-4">
                    <span className={cn(
                      "px-3 py-1 text-sm font-medium rounded-full",
                      getStatusColor(selectedGroup.status)
                    )}>
                      {formatStatus(selectedGroup.status)}
                    </span>
                    <span className="text-sm text-slate-500">
                      {selectedGroup.service_type.charAt(0).toUpperCase() + selectedGroup.service_type.slice(1)}
                    </span>
                  </div>

                  {/* Sub Number - Only visible to owner */}
                  {selectedGroup.my_role === 'owner' && (
                    <div className="mb-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Phone className="w-4 h-4 text-slate-500" />
                          <span className="text-sm text-slate-500">Phone/Account:</span>
                          <span className="font-medium text-slate-800 dark:text-white">
                            {groupDetails?.sub_number || 'Not set'}
                          </span>
                        </div>
                        <button
                          onClick={() => {
                            setEditSubNumber(groupDetails?.sub_number || '');
                            setShowEditSubNumber(true);
                          }}
                          className="p-2 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                        >
                          <Edit className="w-4 h-4 text-sky-500" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Progress */}
                  <div className="mb-4">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-slate-500">Progress</span>
                      <span className="font-medium">
                        {Math.round((selectedGroup.current_amount / selectedGroup.target_amount) * 100)}%
                      </span>
                    </div>
                    <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-sky-400 to-sky-500 rounded-full"
                        style={{ width: `${Math.min((selectedGroup.current_amount / selectedGroup.target_amount) * 100, 100)}%` }}
                      />
                    </div>
                    <p className="text-center mt-2 text-slate-600 dark:text-slate-400">
                      ₦{selectedGroup.current_amount.toLocaleString()} of ₦{selectedGroup.target_amount.toLocaleString()}
                    </p>
                  </div>

                    <div className="flex justify-between text-sm">
                      <span className="flex items-center gap-1 text-slate-500">
                        <CheckCircle2 className="w-4 h-4 text-green-500" />
                        {selectedGroup.paid_members} paid
                      </span>
                      <span className="flex items-center gap-1 text-slate-500">
                        <Clock className="w-4 h-4 text-yellow-500" />
                        {selectedGroup.pending_members} pending
                      </span>
                    </div>

                    {/* Group Info */}
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                      <div className="grid grid-cols-2 gap-3">
                        {(groupDetails?.plan || groupDetails?.plan_type) && (
                          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                            <p className="text-xs text-slate-500">Plan</p>
                            <p className="font-medium text-slate-800 dark:text-white text-sm">
                              {groupDetails?.plan} {groupDetails?.plan_type && `(${groupDetails.plan_type})`}
                            </p>
                          </div>
                        )}
                        {groupDetails?.join_code && (
                          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                            <p className="text-xs text-slate-500">Join Code</p>
                            <div className="flex items-center justify-between">
                              <p className="font-medium text-slate-800 dark:text-white text-sm">
                                {groupDetails?.join_code}
                              </p>
                              <button
                                onClick={() => copyJoinCode(groupDetails!.join_code)}
                                className="text-xs text-sky-500 hover:text-sky-600"
                              >
                                {copiedCode === groupDetails?.join_code ? 'Copied!' : 'Copy'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      {groupDetails?.invite_members && (
                        <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                          <p className="text-xs text-slate-500 mb-2">Invited Members</p>
                          <div className="space-y-1">
                            {groupDetails.invite_members.split(',').map((email, index) => (
                              <p key={index} className="font-medium text-slate-800 dark:text-white text-sm">
                                {email.trim()}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Members */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-slate-800 dark:text-white">
                      Members ({groupDetails.members?.length || 0})
                    </h3>
                    {selectedGroup.my_role === 'owner' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowAddMemberModal(true)}
                        className="border-sky-500 text-sky-500 hover:bg-sky-50"
                      >
                        <UserPlus className="w-4 h-4 mr-1" />
                        Add
                      </Button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {groupDetails.members?.map((member) => (
                      <div 
                        key={member.id}
                        className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar className="w-10 h-10">
                            <AvatarImage src={`${API_BASE}${member.profile_picture}`} />
                            <AvatarFallback className="bg-sky-100 dark:bg-sky-900/30 text-sky-600">
                              {member.email[0].toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium text-slate-800 dark:text-white">{member.email}</p>
                            <p className="text-sm text-slate-500">{member.name}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "px-2 py-1 text-xs font-medium rounded-full",
                            member.role === 'owner' ? 'bg-purple-100 text-purple-600' :
                            member.role === 'admin' ? 'bg-blue-100 text-blue-600' :
                            'bg-slate-100 text-slate-600'
                          )}>
                            {member.role}
                          </span>
                          <span className={cn(
                            "text-xs font-medium",
                            getPaymentStatusColor(member.payment_status)
                          )}>
                            {formatStatus(member.payment_status)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                  {selectedGroup.my_role === 'owner' && selectedGroup.status === 'pending' && (
                  <Button 
                    onClick={() => {
                      setPaymentMethod('choose');
                      setPinPay({ payment_pin: ['', '', '', ''] });
                      setShowPaymentModal(true);
                    }}
                    disabled={!isProgressComplete}
                    className={cn(
                      "w-full py-6",
                      isProgressComplete 
                        ? "bg-sky-500 hover:bg-sky-600" 
                        : "bg-slate-300 dark:bg-slate-700 cursor-not-allowed"
                    )}
                  >
                    <CreditCard className="w-5 h-5 mr-2" />
                    {isProgressComplete ? 'Complete Group Payment' : 'Waiting for full contribution'}
                  </Button>
                )}

                {selectedGroup.my_role === 'owner' && selectedGroup.status === 'pending' && (
                  <Button 
                    onClick={() => handleCancelGroup(selectedGroup.id)}
                    variant="outline"
                    className="w-full text-red-500 border-red-500 hover:bg-red-50 py-6"
                  >
                    <Trash2 className="w-5 h-5 mr-2" />
                    Cancel Group Payment
                  </Button>
                )}

                {selectedGroup.my_role !== 'owner' && selectedGroup.status === 'pending' && (
                  <Button 
                    variant="outline"
                    onClick={() => handleLeaveGroup(selectedGroup.id)}
                    className="w-full text-red-500 border-red-500 hover:bg-red-50 py-6"
                  >
                    <LogOut className="w-5 h-5 mr-2" />
                    Leave Group
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
              </div>
            )}

            {/* Add Member Modal - Owner Only */}
            {selectedGroup.my_role === 'owner' && showAddMemberModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md">
                  <div className="p-6 space-y-4">
                    <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Add Member</h3>
                    <p className="text-sm text-slate-500">Enter the email address of the user you want to add to this group</p>
                    <Input
                      type="email"
                      placeholder="Enter user email (e.g., user@example.com)"
                      value={addMemberEmail}
                      onChange={(e) => setAddMemberEmail(e.target.value)}
                    />
                    <div className="flex gap-3">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowAddMemberModal(false);
                          setAddMemberEmail('');
                        }}
                        className="flex-1"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleAddMember}
                        disabled={addingMember || !addMemberEmail.trim()}
                        className="flex-1 bg-sky-500 hover:bg-sky-600"
                      >
                        {addingMember ? 'Adding...' : 'Add Member'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Edit Sub Number Modal - Owner Only */}
            {selectedGroup.my_role === 'owner' && showEditSubNumber && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md">
                  <div className="p-6 space-y-4">
                    <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Edit Phone/Account Number</h3>
                    <p className="text-sm text-slate-500">Update the phone number or account number for this group payment</p>
                    <Input
                      type="tel"
                      placeholder="Enter phone/account number"
                      value={editSubNumber}
                      onChange={(e) => setEditSubNumber(e.target.value)}
                    />
                    <div className="flex gap-3">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowEditSubNumber(false);
                          setEditSubNumber('');
                        }}
                        className="flex-1"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleEditSubNumber}
                        disabled={editingSubNumber || !editSubNumber.trim()}
                        className="flex-1 bg-sky-500 hover:bg-sky-600"
                      >
                        {editingSubNumber ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Complete Payment Modal - Owner Only */}
            {selectedGroup.my_role === 'owner' && showPaymentModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md">
                  <div className="p-6 space-y-4">
                    <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Complete Group Payment</h3>
                    <p className="text-sm text-slate-500">
                      You are about to pay ₦{selectedGroup?.target_amount?.toLocaleString()} for {selectedGroup?.service_type}
                    </p>
                    <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                      <p className="text-sm text-slate-500">Phone/Account Number</p>
                      <p className="font-medium text-slate-800 dark:text-white">
                        {groupDetails?.sub_number || selectedGroup?.sub_number || 'Not set'}
                      </p>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                      <p className="text-sm text-slate-500">Total Amount</p>
                      <p className="font-medium text-slate-800 dark:text-white">
                        ₦{selectedGroup?.target_amount?.toLocaleString()}
                      </p>
                    </div>
                    {paymentStatusUncertain ? (
                      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Payment status needs checking</p>
                        <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">We could not confirm the result of the last request. Check your transaction history before making another payment. Another attempt is paused to help prevent a duplicate charge.</p>
                        <Button
                          type="button"
                          onClick={() => {
                            setShowPaymentModal(false);
                            navigate('/transaction-history');
                          }}
                          className="w-full bg-sky-500 text-white hover:bg-sky-600"
                        >
                          View transaction history
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setShowPaymentModal(false)} className="w-full">Close</Button>
                      </div>
                    ) : paymentMethod === 'choose' ? (
                      <div className="space-y-3 pt-2">
                        <p className="text-center text-sm text-slate-500 dark:text-slate-400">Choose how you want to confirm this payment.</p>
                        <Button
                          type="button"
                          onClick={() => setPaymentMethod('pin')}
                          className="h-12 w-full rounded-xl bg-sky-500 font-semibold text-white hover:bg-sky-600"
                        >
                          Pay with PIN
                        </Button>
                        {biometricPaymentActive() && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleFingerprintGroupPayment}
                            disabled={processingPayment}
                            className="h-12 w-full rounded-xl border-sky-200 font-semibold text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:text-sky-300 dark:hover:bg-sky-950/30"
                          >
                            <Fingerprint className="mr-2 h-4 w-4" />
                            Pay with fingerprint
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setShowPaymentModal(false)}
                          className="w-full"
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <>
                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">
                          Enter your 4-digit transaction PIN
                        </label>
                        <div className="flex gap-3 justify-center">
                          {[0, 1, 2, 3].map((index) => (
                            <input
                              key={index}
                              type="password"
                              id={`payment_pin${index}`}
                              inputMode="numeric"
                              maxLength={1}
                              value={pinPay.payment_pin[index]}
                              onChange={(e) => handlePaymentPinChange('payment_pin', index, e.target.value)}
                              onKeyDown={(e) => handlePaymentPinKeyDown('payment_pin', index, e)}
                              disabled={processingPayment}
                              className={cn(
                                'h-14 w-14 rounded-xl border-2 text-center text-2xl font-bold outline-none transition-all',
                                'border-slate-200 bg-white text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20',
                                'dark:border-slate-700 dark:bg-slate-800 dark:text-white'
                              )}
                            />
                          ))}
                        </div>
                        <div className="flex gap-3">
                          <Button
                            variant="outline"
                            disabled={processingPayment}
                            onClick={() => {
                              setPaymentMethod('choose');
                              setPinPay({ payment_pin: ['', '', '', ''] });
                            }}
                            className="flex-1"
                          >
                            Back
                          </Button>
                          <Button
                            onClick={handleCompletePayment}
                            disabled={processingPayment || pinPay.payment_pin.join('').length !== 4}
                            className="flex-1 bg-sky-500 hover:bg-sky-600"
                          >
                            {processingPayment ? 'Processing...' : `Pay ₦${selectedGroup?.target_amount?.toLocaleString()}`}
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
        <LoaderComponent />
        <ConfirmDialog />
        <ToastComponent />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        <Header 
          title="Group Payments" 
          subtitle="Split Bills with Friends & Family"
          onMenuClick={() => setSidebarOpen(true)} 
        />

        <main className="flex-1 p-4 md:p-6 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
            </div>
          ) : groups.length === 0 ? (
              <div>
               <div className="flex gap-3">
                <Button 
                  onClick={() => navigate('/services')}
                  className="flex-1 rounded-xl bg-sky-500 hover:bg-sky-600 py-4"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Create Group Payment
                </Button>
                <Button 
                  variant="outline"
                  onClick={() => setShowJoinModal(true)}
                  className="flex-1 rounded-xl py-4 border-sky-500 text-sky-500 hover:bg-sky-50"
                >
                  <UserPlus className="w-5 h-5 mr-2" />
                  Join with Code
                  </Button>
                  <br /><br />
              </div>

              
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-12 text-center">
              
              <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <Users className="w-10 h-10 text-slate-400" />
              </div>
              <h3 className="text-lg font-semibold text-slate-800 dark:text-white mb-2">
                No Group Payments
              </h3>
              <p className="text-slate-500 dark:text-slate-400">
                Create a group payment from Airtime, Data, or Light Bills page
              </p>
            </div>
              </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Action Buttons */}
              <div className="flex gap-3">
                <Button 
                  onClick={() => navigate('/services')}
                  className="flex-1 rounded-xl bg-sky-500 hover:bg-sky-600 py-4"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Create Group Payment
                </Button>
                <Button 
                  variant="outline"
                  onClick={() => setShowJoinModal(true)}
                  className="flex-1 rounded-xl py-4 border-sky-500 text-sky-500 hover:bg-sky-50"
                >
                  <UserPlus className="w-5 h-5 mr-2" />
                  Join with Code
                </Button>
              </div>

              {/* Active Groups */}
              <div>
                <h3 className="font-semibold text-slate-800 dark:text-white mb-4">Your Group Payments</h3>
                
                {/* Filter Buttons */}
                <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
                  {(['all', 'pending', 'completed', 'failed', 'canceled'] as const).map((status) => (
                    <button
                      key={status}
                      onClick={() => setFilter(status)}
                      className={cn(
                        "px-4 py-2 text-sm font-medium rounded-full whitespace-nowrap transition-colors",
                        filter === status
                          ? "bg-sky-500 text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      )}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>

                <div className="grid gap-4">
                  {groups.filter(group => filter === 'all' || group.status === filter).map((group) => (
                    <div 
                      key={group.id} 
                      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 hover:shadow-lg transition-shadow cursor-pointer"
                      onClick={() => {
                        setSelectedGroup(group);
                        fetchGroupDetails(group.id);
                      }}
                    >
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <h4 className="font-semibold text-slate-800 dark:text-white">{group.name}</h4>
                          <p className="text-sm text-slate-500">{group.description || 'No description'}</p>
                        </div>
                        <span className={cn(
                          "px-3 py-1 text-xs font-medium rounded-full",
                          getStatusColor(group.status)
                        )}>
                          {formatStatus(group.status)}
                        </span>
                      </div>

                      {/* Progress */}
                      <div className="mb-4">
                        <div className="flex justify-between text-sm mb-2">
                          <span className="text-slate-500">Progress</span>
                          <span className="font-medium">
                            {Math.round((group.current_amount / group.target_amount) * 100)}%
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-sky-400 to-sky-500 rounded-full transition-all"
                            style={{ width: `${Math.min((group.current_amount / group.target_amount) * 100, 100)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="flex -space-x-2">
                            <div className="w-8 h-8 rounded-full border-2 border-white dark:border-slate-900 bg-sky-100 flex items-center justify-center text-xs font-medium">
                              {group.member_count}
                            </div>
                          </div>
                          <span className="text-sm text-slate-500">
                            {group.paid_members} paid, {group.pending_members} pending
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              copyJoinCode(group.join_code);
                            }}
                            className="flex items-center gap-1 text-xs text-sky-500 hover:text-sky-600"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedCode === group.join_code ? 'Copied!' : group.join_code}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Join Group Modal */}
      {showJoinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md">
            <div className="p-6 space-y-4">
              <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Join Group Payment</h3>
              <p className="text-sm text-slate-500">Enter the 6-character join code to join a group payment</p>
              <Input
                placeholder="Enter join code (e.g., A1B2C3)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                className="text-center tracking-widest"
              />
              <br /> <br />
             <label className="text-center font-semibold text-slate-700 dark:text-slate-300">
        Enter PIn
      </label>
      <div className="flex gap-3 justify-center">
        {[0, 1, 2, 3].map((index) => (
          <input
            key={index}
            ref={Pin}
            type="password"
            id={`current_pin${index}`}
            inputMode="numeric"
            maxLength={1}
            value={pin['current_pin'][index]}
            onChange={(e) => handlePinChange('current_pin', index, e.target.value)}
            onKeyDown={(e) => handleKeyDown('current_pin', index, e)}
            className={cn(
              'w-14 h-14 text-center text-2xl font-bold rounded-xl',
              'border-2 border-slate-200 dark:border-slate-700',
              'focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20',
              'bg-white dark:bg-slate-800 text-slate-800 dark:text-white',
              'outline-none transition-all',
              'current'
            )}
          />
        ))}
      </div>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowJoinModal(false);
                    setJoinCode('');
                    setPin({current_pin: ['','','','']})
                  }}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleJoinGroup}
                  disabled={joining || joinCode.length !== 6 || pin.current_pin.join('').length !== 4}
                  className="flex-1 bg-sky-500 hover:bg-sky-600"
                >
                  {joining ? 'Joining...' : 'Join Group'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ToastComponent />
      <LoaderComponent />
    </div>
  );
}
