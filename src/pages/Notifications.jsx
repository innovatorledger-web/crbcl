import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { notificationsApi } from '../api/notifications';
import { signaturesApi } from '../api/signatures';
import { getNotificationTargetRoute } from '../utils/notificationRoutes';
import { useAuth } from '../context/AuthContext';
import { isUserAdmin } from '../components/auth/AdminProtectedRoute';
import { toast } from '../components/ui/use-toast';
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ShieldAlert,
  Settings,
  RefreshCw,
  Mail,
  MessageSquare,
  RotateCw,
  ExternalLink,
  PenTool,
  XCircle
} from 'lucide-react';
import NotificationPreferencesModal from '../components/NotificationPreferencesModal';

export default function Notifications() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const isAdminReviewer = isUserAdmin(user);
  const [notifications, setNotifications] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'all'); // 'all', 'unread', 'high_priority', 'signatures', 'deliveries'
  const [deliveries, setDeliveries] = useState([]);
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [pendingSignatures, setPendingSignatures] = useState([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [reviewingUserId, setReviewingUserId] = useState(null);
  const [declineReasons, setDeclineReasons] = useState({});
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab && requestedTab !== activeTab) {
      if (requestedTab === 'signatures' && !isAdminReviewer) return;
      setActiveTab(requestedTab);
    }
  }, [searchParams, isAdminReviewer]);

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'signatures') {
      setSearchParams({ tab: 'signatures' }, { replace: true });
    } else if (searchParams.get('tab')) {
      setSearchParams({}, { replace: true });
    }
  };

  const toggleExpand = (id, e) => {
    e?.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (activeTab === 'deliveries') {
      loadDeliveries();
    } else if (activeTab === 'signatures') {
      if (isAdminReviewer) loadPendingSignatures();
    } else {
      loadNotifications();
      if (isAdminReviewer) loadPendingSignatures();
    }
  }, [activeTab, isAdminReviewer]);

  const loadPendingSignatures = async () => {
    if (!isAdminReviewer) return;
    try {
      setPendingLoading(true);
      const list = await signaturesApi.listPendingSignatures();
      setPendingSignatures(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Failed to load pending signatures:', err);
    } finally {
      setPendingLoading(false);
    }
  };

  const handleApproveSignature = async (userId, relatedNotifId = null, e = null) => {
    e?.stopPropagation();
    setReviewingUserId(userId);
    try {
      await signaturesApi.approveUserSignature(userId);
      setPendingSignatures((prev) => prev.filter((item) => String(item.user_id) !== String(userId)));
      if (relatedNotifId) {
        await notificationsApi.markAsRead(relatedNotifId).catch(() => {});
        setNotifications((prev) =>
          prev.map((n) => (n.id === relatedNotifId ? { ...n, is_read: true } : n))
        );
      }
      window.dispatchEvent(new Event('crbcl:notifications-updated'));
      toast({
        title: 'Signature Approved',
        description: 'The staff member has been notified and can now reuse their saved signature.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Approval Failed',
        description: err?.message || 'Could not approve signature.',
      });
    } finally {
      setReviewingUserId(null);
    }
  };

  const handleDeclineSignature = async (userId, relatedNotifId = null, e = null) => {
    e?.stopPropagation();
    setReviewingUserId(userId);
    try {
      const reason = declineReasons[userId] || '';
      await signaturesApi.declineUserSignature(userId, reason);
      setPendingSignatures((prev) => prev.filter((item) => String(item.user_id) !== String(userId)));
      setDeclineReasons((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      if (relatedNotifId) {
        await notificationsApi.markAsRead(relatedNotifId).catch(() => {});
        setNotifications((prev) =>
          prev.map((n) => (n.id === relatedNotifId ? { ...n, is_read: true } : n))
        );
      }
      window.dispatchEvent(new Event('crbcl:notifications-updated'));
      toast({
        title: 'Signature Declined',
        description: 'The staff member has been notified to upload or draw a new signature.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Decline Failed',
        description: err?.message || 'Could not decline signature.',
      });
    } finally {
      setReviewingUserId(null);
    }
  };

  const loadNotifications = async () => {
    try {
      setLoading(true);
      const params = { page: 1, page_size: 50 };
      if (activeTab === 'unread') params.is_read = false;

      const data = await notificationsApi.listNotifications(params);
      let items = data.items || [];
      if (activeTab === 'high_priority') {
        items = items.filter(n => n.priority === 'HIGH' || n.priority === 'URGENT');
      }
      setNotifications(items);
      setTotal(data.total || items.length);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadDeliveries = async () => {
    try {
      setDeliveriesLoading(true);
      const data = await notificationsApi.listDeliveries({ page: 1, page_size: 50 });
      setDeliveries(data.items || []);
    } catch (err) {
      console.error('Failed to load deliveries:', err);
    } finally {
      setDeliveriesLoading(false);
    }
  };

  const handleMarkAsRead = async (id, e) => {
    e?.stopPropagation();
    try {
      await notificationsApi.markAsRead(id);
      setNotifications((prev) =>
        activeTab === 'unread'
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      window.dispatchEvent(new Event('crbcl:notifications-updated'));
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications((prev) =>
        activeTab === 'unread' ? [] : prev.map((n) => ({ ...n, is_read: true }))
      );
      window.dispatchEvent(new Event('crbcl:notifications-updated'));
    } catch (err) {
      console.error('Failed to mark all read:', err);
    }
  };

  const handleRetryDelivery = async (delivId) => {
    try {
      setRetryingId(delivId);
      const res = await notificationsApi.retryDelivery(delivId);
      setDeliveries(prev => prev.map(d => d.id === res.id ? res : d));
    } catch (err) {
      console.error('Failed to retry delivery:', err);
      alert('Failed to retry delivery.');
    } finally {
      setRetryingId(null);
    }
  };

  const getTargetRoute = (notif) => getNotificationTargetRoute(notif, user);

  const handleNavigateRelated = (notif) => {
    if (!notif.is_read) {
      handleMarkAsRead(notif.id);
    }
    const targetRoute = getTargetRoute(notif);
    if (targetRoute) {
      navigate(targetRoute);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-card p-6 rounded-2xl border border-border shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Notification Center</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
              <Bell className="w-3 h-3" /> Multi-Channel Alerts
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            In-app notices, court reminders, case assignments, and compliance dispatch audits
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleMarkAllAsRead}
            className="px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-secondary-foreground text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4 text-emerald-500" />
            <span>Mark All as Read</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPreferencesOpen(true)}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-all shadow-sm flex items-center gap-2"
          >
            <Settings className="w-4 h-4" />
            <span>Delivery Preferences</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => handleSelectTab('all')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'all'
              ? 'bg-secondary text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          All Notifications
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('unread')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'unread'
              ? 'bg-secondary text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Unread Only
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('high_priority')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'high_priority'
              ? 'bg-secondary text-rose-500 shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          High Priority &amp; Compliance
        </button>
        {isAdminReviewer && (
          <button
            type="button"
            onClick={() => handleSelectTab('signatures')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'signatures'
                ? 'bg-secondary text-amber-600 shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Signature Approvals</span>
            {pendingSignatures.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                {pendingSignatures.length}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => handleSelectTab('deliveries')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'deliveries'
              ? 'bg-secondary text-indigo-500 shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Delivery Audit Logs
        </button>
      </div>

      {/* Main Container */}
      {activeTab === 'signatures' && isAdminReviewer ? (
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/40">
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
              <PenTool className="w-4 h-4 text-amber-600" />
              <span>Pending Staff Signature Approvals ({pendingSignatures.length})</span>
            </h3>
            <button
              type="button"
              onClick={loadPendingSignatures}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pendingLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {pendingLoading ? (
            <div className="py-20 text-center text-muted-foreground text-sm">Loading pending signatures...</div>
          ) : pendingSignatures.length === 0 ? (
            <div className="py-20 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500/60" />
              <div className="font-semibold text-foreground">All staff signatures reviewed</div>
              <div className="text-xs">No signatures are currently waiting for IT Administrator approval.</div>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {pendingSignatures.map((item) => {
                const busy = reviewingUserId === item.user_id;
                return (
                  <div key={item.user_id} className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="space-y-3 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground">{item.full_name}</span>
                        <span className="text-xs text-muted-foreground">({item.email})</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          {item.method === 'UPLOAD' ? 'Uploaded Image' : 'Drawn Signature'}
                        </span>
                        {item.roles?.map((r) => (
                          <span key={r} className="px-2 py-0.5 rounded-md text-[10px] bg-secondary text-secondary-foreground uppercase font-semibold">
                            {r}
                          </span>
                        ))}
                      </div>

                      <div className="rounded-xl border border-border bg-white p-4 flex items-center justify-center max-w-md shadow-inner">
                        <img
                          src={item.data_url}
                          alt={`Signature preview for ${item.full_name}`}
                          className="max-h-28 w-auto object-contain"
                        />
                      </div>

                      {item.submitted_at && (
                        <div className="text-[11px] text-muted-foreground">
                          Submitted: {new Date(item.submitted_at).toLocaleString()}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2.5 w-full lg:w-72 shrink-0">
                      <input
                        type="text"
                        value={declineReasons[item.user_id] || ''}
                        onChange={(e) =>
                          setDeclineReasons((prev) => ({ ...prev, [item.user_id]: e.target.value }))
                        }
                        placeholder="Optional reason if declining..."
                        disabled={busy}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => handleApproveSignature(item.user_id, null, e)}
                          className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => handleDeclineSignature(item.user_id, null, e)}
                          className="flex-1 px-3 py-2 rounded-xl bg-destructive hover:bg-destructive/90 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Decline</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'deliveries' ? (
        /* Deliveries Audit Table */
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/40">
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
              <Mail className="w-4 h-4 text-indigo-500" />
              <span>Multi-Channel Outbox Deliveries ({deliveries.length})</span>
            </h3>
            <button
              type="button"
              onClick={loadDeliveries}
              className="p-1.5 rounded-lg bg-secondary text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {deliveriesLoading ? (
            <div className="py-20 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-primary" />
              <span>Loading delivery logs...</span>
            </div>
          ) : deliveries.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground text-xs">
              No delivery records found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Channel</th>
                    <th className="py-3 px-4 font-semibold">Recipient</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Attempts</th>
                    <th className="py-3 px-4 font-semibold">Sent / Timestamp</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-foreground">
                  {deliveries.map((deliv) => (
                    <tr key={deliv.id} className="hover:bg-muted/50 transition-colors">
                      <td className="py-3.5 px-4 font-bold flex items-center gap-1.5">
                        {deliv.channel === 'EMAIL' ? <Mail className="w-3.5 h-3.5 text-emerald-500" /> :
                         deliv.channel === 'SMS' ? <MessageSquare className="w-3.5 h-3.5 text-sky-500" /> :
                         <Bell className="w-3.5 h-3.5 text-amber-500" />}
                        <span>{deliv.channel}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-muted-foreground">
                        {deliv.recipient_address}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          deliv.status === 'SENT' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' :
                          deliv.status === 'FAILED' ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30' :
                          'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                        }`}>
                          {deliv.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-muted-foreground">
                        {deliv.attempt_count} / {deliv.max_attempts}
                      </td>
                      <td className="py-3.5 px-4 text-muted-foreground">
                        {new Date(deliv.created_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {deliv.status === 'FAILED' && (
                          <button
                            type="button"
                            disabled={retryingId === deliv.id}
                            onClick={() => handleRetryDelivery(deliv.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 border border-rose-500/20 text-[11px] font-semibold flex items-center gap-1 ml-auto"
                          >
                            <RotateCw className={`w-3 h-3 ${retryingId === deliv.id ? 'animate-spin' : ''}`} />
                            <span>Retry</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Notifications List */
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="py-24 text-center text-muted-foreground text-sm flex flex-col items-center gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-primary" />
              <span>Loading notifications...</span>
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-20 text-center p-8 flex flex-col items-center gap-3">
              <Bell className="w-12 h-12 text-muted-foreground/40" />
              <h3 className="text-base font-semibold text-foreground">No notifications in this view</h3>
              <p className="text-xs text-muted-foreground max-w-sm">
                You're all caught up with your case updates, reminders, and team activity.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((notif) => {
                const isUrgent = notif.priority === 'URGENT' || notif.priority === 'HIGH';
                const targetRoute = getTargetRoute(notif);
                const msg = notif.message || '';
                const isLong = msg.length > 160;
                const isExpanded = expandedIds.has(notif.id);
                const displayedMsg = isLong && !isExpanded ? `${msg.slice(0, 160).trimEnd()}...` : msg;
                const matchingPendingSig =
                  isAdminReviewer && notif.type === 'SIGNATURE_APPROVAL_REQUEST'
                    ? pendingSignatures.find(
                        (s) => String(s.user_id) === String(notif.related_entity_id)
                      )
                    : null;
                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNavigateRelated(notif)}
                    className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 cursor-pointer hover:bg-muted/50 transition-colors ${
                      !notif.is_read ? 'bg-primary/5' : ''
                    }`}
                  >
                    <div className="flex items-start gap-4 flex-1">
                      <div className={`p-2.5 rounded-2xl shrink-0 border ${
                        isUrgent
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                      }`}>
                        <ShieldAlert className="w-5 h-5" />
                      </div>

                      <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-sm font-bold ${!notif.is_read ? 'text-foreground' : 'text-muted-foreground'}`}>
                            {notif.title}
                          </span>
                          {!notif.is_read && (
                            <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                          )}
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isUrgent
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                              : 'bg-secondary text-secondary-foreground'
                          }`}>
                            {notif.priority}
                          </span>
                        </div>

                        <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
                          {displayedMsg}
                          {isLong && (
                            <button
                              type="button"
                              onClick={(e) => toggleExpand(notif.id, e)}
                              className="ml-1.5 text-primary font-semibold hover:underline"
                            >
                              {isExpanded ? 'Read less' : 'Read more'}
                            </button>
                          )}
                        </p>

                        {matchingPendingSig && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-3 p-3 rounded-xl border border-border bg-muted/30 space-y-2.5 max-w-md cursor-default"
                          >
                            <div className="rounded-lg border border-border bg-white p-2.5 flex items-center justify-center">
                              <img
                                src={matchingPendingSig.data_url}
                                alt={`Signature preview for ${matchingPendingSig.full_name}`}
                                className="max-h-20 w-auto object-contain"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={declineReasons[matchingPendingSig.user_id] || ''}
                                onChange={(e) =>
                                  setDeclineReasons((prev) => ({
                                    ...prev,
                                    [matchingPendingSig.user_id]: e.target.value,
                                  }))
                                }
                                placeholder="Optional decline reason..."
                                disabled={reviewingUserId === matchingPendingSig.user_id}
                                className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                              />
                              <button
                                type="button"
                                disabled={reviewingUserId === matchingPendingSig.user_id}
                                onClick={(e) => handleApproveSignature(matchingPendingSig.user_id, notif.id, e)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={reviewingUserId === matchingPendingSig.user_id}
                                onClick={(e) => handleDeclineSignature(matchingPendingSig.user_id, notif.id, e)}
                                className="px-3 py-1.5 rounded-lg bg-destructive hover:bg-destructive/90 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Decline
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="text-[11px] text-muted-foreground pt-1">
                          {new Date(notif.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!notif.is_read && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(notif.id, e)}
                          title="Mark as read"
                          className="px-3 py-1.5 rounded-xl bg-secondary hover:bg-secondary/80 text-secondary-foreground text-xs font-medium transition-colors flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Read</span>
                        </button>
                      )}
                      {targetRoute && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleNavigateRelated(notif);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition-colors flex items-center gap-1"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Notification Preferences Modal */}
      <NotificationPreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
      />
    </div>
  );
}
