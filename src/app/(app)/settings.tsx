import { router } from 'expo-router';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Database,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AuthTextField,
  type AuthTextInputRef,
} from '@/components/AuthTextField';
import { IconButton } from '@/components/IconButton';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PillButton } from '@/components/PillButton';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { seedSampleDataForUser } from '@/dev/seedSampleData';
import { useSyncStatus } from '@/hooks';
import type { NotificationPermissionStatus } from '@/notifications';
import { getServiceContainer } from '@/services';
import {
  getAuthErrorMessage,
  isRequiresRecentLoginError,
} from '@/lib/authErrors';
import {
  getPasswordStrength,
  getUserInitial,
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from '@/lib/authValidation';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

interface BottomSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}

function SettingsSheet({
  visible,
  title,
  onClose,
  disabled = false,
  children,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={() => {
        if (!disabled) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.sheetDismiss}
          onPress={() => {
            if (!disabled) onClose();
          }}
          accessibilityLabel={`Close ${title}`}
        />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <IconButton
              variant="ghost"
              size={48}
              accessibilityLabel="Close"
              onPress={() => {
                if (!disabled) onClose();
              }}
            >
              <X size={20} color={colors.ink} />
            </IconButton>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetScrollContent}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const {
    user,
    profile,
    updateName,
    updateMonthEndNotificationsEnabled,
    updateEmail,
    updatePassword,
    signOut,
    deleteAccount,
  } = useAuth();
  const { showToast } = useToast();
  const {
    pendingCount,
    failedCount,
    failedOps,
    retryFailedOp,
    discardFailedOp,
  } = useSyncStatus();
  const unsyncedCount = pendingCount + failedCount;

  const currentName = profile?.name ?? user?.displayName ?? '';
  const currentEmail = user?.email ?? profile?.email ?? '';
  const userInitial = getUserInitial(currentName, currentEmail);

  // Inline Name editing
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  // Dev-only sample data & notification tools state
  const [devUnlocked, setDevUnlocked] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [simulatingMonthEnd, setSimulatingMonthEnd] = useState(false);
  const [sendingTestNotif, setSendingTestNotif] = useState<
    'within' | 'exceeded' | null
  >(null);

  // Month-end notifications preference & system permission status
  const monthEndEnabled = profile?.monthEndNotificationsEnabled ?? true;
  const [togglingNotifications, setTogglingNotifications] = useState(false);
  const [permissionStatus, setPermissionStatus] =
    useState<NotificationPermissionStatus>('granted');

  useEffect(() => {
    const refreshPermission = () => {
      getServiceContainer()
        .notificationScheduler.getPermissionStatus()
        .then(setPermissionStatus)
        .catch(() => {});
    };

    refreshPermission();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshPermission();
      }
    });
    return () => sub.remove();
  }, []);

  const handleToggleMonthEndNotifications = async (nextValue: boolean) => {
    if (togglingNotifications) return;
    setTogglingNotifications(true);
    try {
      if (nextValue) {
        const { notificationScheduler } = getServiceContainer();
        let status = await notificationScheduler.getPermissionStatus();
        if (status === 'undetermined') {
          status = await notificationScheduler.requestPermission();
        }
        setPermissionStatus(status);
      }
      await updateMonthEndNotificationsEnabled(nextValue);
      showToast(
        nextValue
          ? 'Month-end budget notifications enabled.'
          : 'Month-end budget notifications turned off.',
      );
    } catch (error) {
      showToast({
        message: getAuthErrorMessage(
          error,
          'Could not update notification preference. Please try again.',
        ),
        tone: 'error',
      });
    } finally {
      setTogglingNotifications(false);
    }
  };

  const handleSendTestNotification = async (variant: 'within' | 'exceeded') => {
    if (!__DEV__ || sendingTestNotif) return;
    setSendingTestNotif(variant);
    try {
      const status = await getServiceContainer().services.notification.scheduleTestNotification(
        variant,
        5,
      );
      setPermissionStatus(status);
      if (status !== 'granted') {
        showToast({
          message: 'Notification permission is denied. Enable it in system settings.',
          tone: 'error',
        });
      } else {
        showToast(
          `Scheduled ${variant === 'within' ? 'within-budget' : 'exceeded'} test notification in 5 seconds.`,
        );
      }
    } catch {
      showToast({
        message: 'Could not schedule test notification.',
        tone: 'error',
      });
    } finally {
      setSendingTestNotif(null);
    }
  };

  const handleSimulateMonthEnd = async () => {
    if (!__DEV__ || !user?.uid || simulatingMonthEnd) return;
    setSimulatingMonthEnd(true);
    try {
      const created =
        await getServiceContainer().services.notification.finalizeClosedMonths(
          user.uid,
          { includeCurrentMonth: true },
        );
      if (created.length === 0) {
        showToast(
          'No new summaries created (already exists or current month has no budget/purchases).',
        );
      } else {
        showToast(
          `Created ${created.length} month-end ${created.length === 1 ? 'summary' : 'summaries'} in your inbox.`,
        );
      }
    } catch {
      showToast({
        message: 'Could not simulate month end.',
        tone: 'error',
      });
    } finally {
      setSimulatingMonthEnd(false);
    }
  };

  const handleSeedSampleData = async () => {
    if (!__DEV__ || !user?.uid || seedingSample) return;
    setSeedingSample(true);
    try {
      const result = await seedSampleDataForUser(user.uid);
      showToast(
        `Added ${result.itemsCreated} sample items for ${result.previousMonth} & ${result.currentMonth}.`,
      );
    } catch (error) {
      showToast({
        message: getAuthErrorMessage(
          error,
          'Could not populate sample data. Please try again.',
        ),
        tone: 'error',
      });
    } finally {
      setSeedingSample(false);
    }
  };

  const nameInput = nameDraft ?? currentName;
  const nameChanged = nameInput.trim() !== currentName.trim();

  const handleSaveName = async () => {
    setNameError(null);
    const err = validateName(nameInput);
    if (err) {
      setNameError(err);
      return;
    }

    setSavingName(true);
    try {
      await updateName(nameInput);
      setNameDraft(null);
      showToast('Name updated.');
    } catch (error) {
      setNameError(
        getAuthErrorMessage(error, 'Unable to update your name. Please try again.'),
      );
    } finally {
      setSavingName(false);
    }
  };

  // Update Email sheet
  const [showEmailSheet, setShowEmailSheet] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const emailPasswordRef = useRef<AuthTextInputRef | null>(null);

  const openEmailSheet = () => {
    setNewEmail('');
    setEmailPassword('');
    setEmailError(null);
    setEmailSentTo(null);
    setShowEmailSheet(true);
  };

  const closeEmailSheet = () => {
    setEmailPassword('');
    setEmailError(null);
    setEmailSentTo(null);
    setShowEmailSheet(false);
  };

  const handleUpdateEmail = async () => {
    setEmailError(null);
    const errEmail = validateEmail(newEmail);
    if (errEmail) {
      setEmailError(errEmail);
      return;
    }
    if (emailPassword.length === 0) {
      setEmailError('Please enter your current password to confirm this change.');
      emailPasswordRef.current?.focus();
      return;
    }

    setSavingEmail(true);
    try {
      await updateEmail(newEmail, emailPassword);
      const sentAddress = newEmail.trim().toLowerCase();
      setEmailPassword('');
      setEmailSentTo(sentAddress);
      showToast('Verification link sent to your new email.');
    } catch (error) {
      if (isRequiresRecentLoginError(error)) {
        setEmailPassword('');
        setEmailError(
          'For your security, please re-enter your current password and try again.',
        );
        emailPasswordRef.current?.focus();
      } else {
        setEmailError(
          getAuthErrorMessage(
            error,
            'Unable to send the verification link. Please try again.',
          ),
        );
      }
    } finally {
      setSavingEmail(false);
    }
  };

  // Change Password sheet
  const [showPasswordSheet, setShowPasswordSheet] = useState(false);
  const [curPassword, setCurPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmNextPassword, setConfirmNextPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  const curPasswordRef = useRef<AuthTextInputRef | null>(null);
  const nextPasswordRef = useRef<AuthTextInputRef | null>(null);
  const confirmNextPasswordRef = useRef<AuthTextInputRef | null>(null);

  const nextPasswordStrength = useMemo(
    () => getPasswordStrength(nextPassword),
    [nextPassword],
  );

  const openPasswordSheet = () => {
    setCurPassword('');
    setNextPassword('');
    setConfirmNextPassword('');
    setPasswordError(null);
    setShowPasswordSheet(true);
  };

  const closePasswordSheet = () => {
    setCurPassword('');
    setNextPassword('');
    setConfirmNextPassword('');
    setPasswordError(null);
    setShowPasswordSheet(false);
  };

  const handleChangePassword = async () => {
    setPasswordError(null);
    if (curPassword.length === 0) {
      setPasswordError('Please enter your current password.');
      curPasswordRef.current?.focus();
      return;
    }
    const errNew = validatePassword(nextPassword);
    if (errNew) {
      setPasswordError(errNew);
      return;
    }
    const errConfirm = validateConfirmPassword(nextPassword, confirmNextPassword);
    if (errConfirm) {
      setPasswordError(errConfirm);
      return;
    }

    setSavingPassword(true);
    try {
      await updatePassword(curPassword, nextPassword);
      closePasswordSheet();
      showToast('Password updated.');
    } catch (error) {
      if (isRequiresRecentLoginError(error)) {
        setCurPassword('');
        setPasswordError(
          'For your security, please re-enter your current password and try again.',
        );
        curPasswordRef.current?.focus();
      } else {
        setPasswordError(
          getAuthErrorMessage(
            error,
            'Unable to update your password. Please try again.',
          ),
        );
      }
    } finally {
      setSavingPassword(false);
    }
  };

  // Sign out confirmation sheet
  const [showSignOutSheet, setShowSignOutSheet] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setShowSignOutSheet(false);
    } catch (error) {
      showToast({
        message: getAuthErrorMessage(error, 'Unable to sign out right now.'),
        tone: 'error',
      });
      setSigningOut(false);
    }
  };

  // Delete account 2-step sheet
  const [showDeleteSheet, setShowDeleteSheet] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'password' | 'confirm'>('password');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletePasswordRef = useRef<AuthTextInputRef | null>(null);

  const openDeleteSheet = () => {
    setDeleteStep('password');
    setDeletePassword('');
    setDeleteError(null);
    setShowDeleteSheet(true);
  };

  const closeDeleteSheet = () => {
    setDeletePassword('');
    setDeleteError(null);
    setDeleteStep('password');
    setShowDeleteSheet(false);
  };

  const handleDeleteNextStep = () => {
    setDeleteError(null);
    if (deletePassword.length === 0) {
      setDeleteError('Please enter your current password to continue.');
      deletePasswordRef.current?.focus();
      return;
    }
    setDeleteStep('confirm');
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteAccount(deletePassword);
      setDeletePassword('');
      setShowDeleteSheet(false);
      showToast('Your account has been deleted.');
    } catch (error) {
      if (isRequiresRecentLoginError(error)) {
        setDeleteStep('password');
        setDeletePassword('');
        setDeleteError(
          'For your security, please re-enter your current password to delete your account.',
        );
      } else {
        setDeleteStep('password');
        setDeleteError(
          getAuthErrorMessage(
            error,
            'Unable to delete your account. Please try again.',
          ),
        );
      }
      setDeleting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.xxl,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <IconButton
            variant="white"
            accessibilityLabel="Back to home"
            onPress={() => router.back()}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
          </IconButton>
          <Text style={styles.headerTitle}>Settings</Text>
          <View style={styles.headerSpacer} />
        </View>

        <OfflineBanner />

        {failedOps.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, styles.dangerSectionLabel]}>
              Sync issues ({failedOps.length})
            </Text>
            <View style={styles.card}>
              {failedOps.map((op, index) => (
                <React.Fragment key={op.opId}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.failedOpRow}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {op.label ?? op.type}
                      </Text>
                      <Text style={styles.failedOpError} numberOfLines={2}>
                        {op.lastError ?? 'Could not be saved to the server.'}
                      </Text>
                    </View>
                    <View style={styles.failedOpActions}>
                      <Pressable
                        onPress={() => {
                          void retryFailedOp(op.opId);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Retry ${op.label ?? op.type}`}
                        android_ripple={{ color: alpha.ink10 }}
                        style={({ pressed }) => [
                          styles.syncSmallBtn,
                          styles.syncRetryBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <RefreshCw size={13} color={colors.white} strokeWidth={2.3} />
                        <Text style={styles.syncRetryText}>Retry</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          void discardFailedOp(op.opId);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Discard ${op.label ?? op.type}`}
                        android_ripple={{ color: alpha.danger18 }}
                        style={({ pressed }) => [
                          styles.syncSmallBtn,
                          styles.syncDiscardBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.syncDiscardText}>Discard</Text>
                      </Pressable>
                    </View>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </View>
        ) : null}

        {/* User profile summary card */}
        <View style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Text style={styles.profileAvatarText}>{userInitial}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {currentName || 'Sika Member'}
            </Text>
            <Text style={styles.profileEmail} numberOfLines={1}>
              {currentEmail}
            </Text>
          </View>
        </View>

        {/* Account details */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Account details</Text>
          <View style={styles.card}>
            {/* Inline Name edit */}
            <View style={styles.nameEditor}>
              <AuthTextField
                label="Full name"
                value={nameInput}
                onChangeText={(val) => {
                  setNameDraft(val);
                  if (nameError) setNameError(null);
                }}
                error={nameError}
                disabled={savingName}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="done"
                onSubmitEditing={nameChanged ? handleSaveName : undefined}
              />
              {nameChanged ? (
                <PillButton
                  label="Save name"
                  variant="ink"
                  loading={savingName}
                  disabled={savingName}
                  onPress={handleSaveName}
                  style={styles.inlineSaveBtn}
                />
              ) : null}
            </View>

            <View style={styles.divider} />

            {/* Email row */}
            <Pressable
              onPress={openEmailSheet}
              accessibilityRole="button"
              accessibilityLabel="Change email address"
              android_ripple={{ color: alpha.ink06 }}
              style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.sky }]}>
                <Mail size={18} color={colors.ink} strokeWidth={2.2} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Email address</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {currentEmail}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Pressable>

            <View style={styles.divider} />

            {/* Change password row */}
            <Pressable
              onPress={openPasswordSheet}
              accessibilityRole="button"
              accessibilityLabel="Change password"
              android_ripple={{ color: alpha.ink06 }}
              style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.lavender }]}>
                <KeyRound size={18} color={colors.ink} strokeWidth={2.2} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Change password</Text>
                <Text style={styles.rowSubtitle}>Update your login password</Text>
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        {/* Notifications */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Notifications</Text>
          <View style={styles.card}>
            <View style={styles.actionRow}>
              <View style={[styles.rowIcon, { backgroundColor: colors.lime }]}>
                <Bell size={18} color={colors.ink} strokeWidth={2.2} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Month-end budget notifications</Text>
                <Text style={styles.rowSubtitle}>
                  Local recap at 9:00 AM on the 1st of each month
                </Text>
              </View>
              <Switch
                value={monthEndEnabled}
                onValueChange={(val) => {
                  void handleToggleMonthEndNotifications(val);
                }}
                disabled={togglingNotifications}
                trackColor={{ false: alpha.ink16, true: colors.ink }}
                thumbColor={monthEndEnabled ? colors.lime : colors.white}
                accessibilityLabel="Month-end budget notifications"
              />
            </View>

            {permissionStatus === 'denied' ? (
              <>
                <View style={styles.divider} />
                <View style={styles.permHintRow}>
                  <Text style={styles.permHintText}>
                    Notifications are blocked in your device settings. In-app
                    summaries will still appear under the bell icon.
                  </Text>
                  <Pressable
                    onPress={() => {
                      void Linking.openSettings();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Open system settings"
                    android_ripple={{ color: alpha.ink10 }}
                    style={({ pressed }) => [
                      styles.openSettingsBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <ExternalLink size={14} color={colors.ink} strokeWidth={2.2} />
                    <Text style={styles.openSettingsText}>
                      Open system settings
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* Session */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Session</Text>
          <View style={styles.card}>
            <Pressable
              onPress={() => setShowSignOutSheet(true)}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              android_ripple={{ color: alpha.ink06 }}
              style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.lime }]}>
                <LogOut size={18} color={colors.ink} strokeWidth={2.2} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Sign out</Text>
                <Text style={styles.rowSubtitle}>
                  Sign out of Sika on this device
                </Text>
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        {/* Danger zone */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, styles.dangerSectionLabel]}>
            Danger zone
          </Text>
          <View style={styles.dangerCard}>
            <View style={styles.dangerInfo}>
              <View style={styles.dangerIconWrap}>
                <Trash2 size={18} color={colors.danger} strokeWidth={2.2} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.dangerTitle}>Delete account</Text>
                <Text style={styles.dangerSubtitle}>
                  Permanently delete your account, budgets, items, and purchase
                  history. This cannot be undone.
                </Text>
              </View>
            </View>
            <PillButton
              label="Delete account"
              variant="danger"
              onPress={openDeleteSheet}
            />
          </View>
        </View>

        {__DEV__ ? (
          <View style={styles.section}>
            <Pressable
              onPress={() => setDevUnlocked((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Toggle developer tools"
              style={styles.devTrigger}
            >
              <Text style={styles.devTriggerText}>
                Sika · Dev build {devUnlocked ? '(hide tools)' : '(tap for dev tools)'}
              </Text>
            </Pressable>

            {devUnlocked ? (
              <View style={styles.card}>
                <View style={styles.actionRow}>
                  <View style={[styles.rowIcon, { backgroundColor: colors.lavender }]}>
                    <Database size={18} color={colors.ink} strokeWidth={2.2} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Populate sample data</Text>
                    <Text style={styles.rowSubtitle}>
                      Adds 2 months of sample budgets, 14 items, and purchase
                      records via services
                    </Text>
                  </View>
                </View>
                <View style={styles.devBtnWrap}>
                  <PillButton
                    label="Load sample data"
                    variant="lavender"
                    loading={seedingSample}
                    disabled={seedingSample}
                    onPress={handleSeedSampleData}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.actionRow}>
                  <View style={[styles.rowIcon, { backgroundColor: colors.lime }]}>
                    <BellRing size={18} color={colors.ink} strokeWidth={2.2} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Test local notification (5s)</Text>
                    <Text style={styles.rowSubtitle}>
                      Fires a real local notification in 5 seconds for either variant
                    </Text>
                  </View>
                </View>
                <View style={styles.devBtnStack}>
                  <PillButton
                    label="Test within-budget (5s)"
                    variant="lime"
                    loading={sendingTestNotif === 'within'}
                    disabled={sendingTestNotif !== null}
                    onPress={() => {
                      void handleSendTestNotification('within');
                    }}
                  />
                  <PillButton
                    label="Test exceeded-budget (5s)"
                    variant="outline"
                    loading={sendingTestNotif === 'exceeded'}
                    disabled={sendingTestNotif !== null}
                    onPress={() => {
                      void handleSendTestNotification('exceeded');
                    }}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.actionRow}>
                  <View style={[styles.rowIcon, { backgroundColor: colors.sky }]}>
                    <CalendarCheck size={18} color={colors.ink} strokeWidth={2.2} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Simulate month end</Text>
                    <Text style={styles.rowSubtitle}>
                      Runs catch-up with the current month treated as closed
                    </Text>
                  </View>
                </View>
                <View style={styles.devBtnWrap}>
                  <PillButton
                    label="Simulate month end"
                    variant="ink"
                    loading={simulatingMonthEnd}
                    disabled={simulatingMonthEnd}
                    onPress={() => {
                      void handleSimulateMonthEnd();
                    }}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* Update Email Sheet */}
      <SettingsSheet
        visible={showEmailSheet}
        title="Change email"
        onClose={closeEmailSheet}
        disabled={savingEmail}
      >
        {emailSentTo ? (
          <View style={styles.confirmationBox}>
            <View style={styles.successCircle}>
              <CheckCircle2 size={28} color={colors.ink} strokeWidth={2.2} />
            </View>
            <Text style={styles.confirmationTitle}>Check your inbox</Text>
            <Text style={styles.confirmationText}>
              We sent a verification link to {emailSentTo}. Open the link in
              that email to finish updating your email address.
            </Text>
            <PillButton
              label="Done"
              variant="ink"
              onPress={closeEmailSheet}
              style={styles.sheetActionBtn}
            />
          </View>
        ) : (
          <View style={styles.sheetForm}>
            <Text style={styles.sheetHelp}>
              We will send a confirmation link to your new email address. Your
              email updates once you confirm it.
            </Text>

            {emailError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AlertCircle size={18} color={colors.danger} strokeWidth={2.2} />
                <Text style={styles.errorBannerText}>{emailError}</Text>
              </View>
            ) : null}

            <AuthTextField
              label="New email address"
              placeholder="new@example.com"
              value={newEmail}
              onChangeText={(val) => {
                setNewEmail(val);
                if (emailError) setEmailError(null);
              }}
              disabled={savingEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={() => emailPasswordRef.current?.focus()}
            />

            <AuthTextField
              inputRef={emailPasswordRef}
              label="Current password"
              placeholder="Enter your current password"
              value={emailPassword}
              onChangeText={(val) => {
                setEmailPassword(val);
                if (emailError) setEmailError(null);
              }}
              disabled={savingEmail}
              isPassword
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleUpdateEmail}
            />

            <PillButton
              label="Send verification link"
              variant="ink"
              loading={savingEmail}
              disabled={savingEmail}
              onPress={handleUpdateEmail}
              style={styles.sheetActionBtn}
            />
          </View>
        )}
      </SettingsSheet>

      {/* Change Password Sheet */}
      <SettingsSheet
        visible={showPasswordSheet}
        title="Change password"
        onClose={closePasswordSheet}
        disabled={savingPassword}
      >
        <View style={styles.sheetForm}>
          {passwordError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.errorBannerText}>{passwordError}</Text>
            </View>
          ) : null}

          <AuthTextField
            inputRef={curPasswordRef}
            label="Current password"
            placeholder="Enter your current password"
            value={curPassword}
            onChangeText={(val) => {
              setCurPassword(val);
              if (passwordError) setPasswordError(null);
            }}
            disabled={savingPassword}
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="next"
            onSubmitEditing={() => nextPasswordRef.current?.focus()}
          />

          <AuthTextField
            inputRef={nextPasswordRef}
            label="New password"
            placeholder="At least 8 characters"
            value={nextPassword}
            onChangeText={(val) => {
              setNextPassword(val);
              if (passwordError) setPasswordError(null);
            }}
            helperText={
              nextPasswordStrength.label
                ? `${nextPasswordStrength.label} — ${nextPasswordStrength.hint}`
                : nextPasswordStrength.hint
            }
            disabled={savingPassword}
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirmNextPasswordRef.current?.focus()}
          />

          <AuthTextField
            inputRef={confirmNextPasswordRef}
            label="Confirm new password"
            placeholder="Re-enter your new password"
            value={confirmNextPassword}
            onChangeText={(val) => {
              setConfirmNextPassword(val);
              if (passwordError) setPasswordError(null);
            }}
            disabled={savingPassword}
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={handleChangePassword}
          />

          <PillButton
            label="Update password"
            variant="ink"
            loading={savingPassword}
            disabled={savingPassword}
            onPress={handleChangePassword}
            style={styles.sheetActionBtn}
          />
        </View>
      </SettingsSheet>

      {/* Sign Out Confirmation Sheet */}
      <SettingsSheet
        visible={showSignOutSheet}
        title="Sign out"
        onClose={() => setShowSignOutSheet(false)}
        disabled={signingOut}
      >
        <View style={styles.sheetForm}>
          {unsyncedCount > 0 ? (
            <View style={styles.warningBox} accessibilityRole="alert">
              <AlertTriangle size={20} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.warningBoxText}>
                {unsyncedCount}{' '}
                {unsyncedCount === 1 ? "change hasn't" : "changes haven't"} synced
                yet. They’ll stay on this device and sync next time you sign in.
              </Text>
            </View>
          ) : (
            <Text style={styles.sheetHelp}>
              Are you sure you want to sign out of Sika on this device? Your
              budgets stay safely synced in your account.
            </Text>
          )}
          <View style={styles.sheetBtnStack}>
            <PillButton
              label={unsyncedCount > 0 ? 'Sign out anyway' : 'Sign out'}
              variant="ink"
              loading={signingOut}
              disabled={signingOut}
              onPress={handleConfirmSignOut}
            />
            <PillButton
              label="Cancel"
              variant="outline"
              disabled={signingOut}
              onPress={() => setShowSignOutSheet(false)}
            />
          </View>
        </View>
      </SettingsSheet>

      {/* Delete Account 2-step Sheet */}
      <SettingsSheet
        visible={showDeleteSheet}
        title="Delete account"
        onClose={closeDeleteSheet}
        disabled={deleting}
      >
        {deleteStep === 'password' ? (
          <View style={styles.sheetForm}>
            <View style={styles.warningBox}>
              <AlertTriangle size={20} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.warningBoxText}>
                This permanently deletes your profile, monthly budgets, items,
                and all purchase records.
              </Text>
            </View>

            {deleteError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AlertCircle size={18} color={colors.danger} strokeWidth={2.2} />
                <Text style={styles.errorBannerText}>{deleteError}</Text>
              </View>
            ) : null}

            <AuthTextField
              inputRef={deletePasswordRef}
              label="Current password"
              placeholder="Enter your password to verify"
              value={deletePassword}
              onChangeText={(val) => {
                setDeletePassword(val);
                if (deleteError) setDeleteError(null);
              }}
              disabled={deleting}
              isPassword
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleDeleteNextStep}
            />

            <View style={styles.sheetBtnStack}>
              <PillButton
                label="Continue"
                variant="danger"
                onPress={handleDeleteNextStep}
              />
              <PillButton
                label="Cancel"
                variant="outline"
                onPress={closeDeleteSheet}
              />
            </View>
          </View>
        ) : (
          <View style={styles.sheetForm}>
            <View style={styles.warningBox}>
              <AlertTriangle size={20} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.warningBoxText}>
                Final confirmation: deleting {currentEmail} cannot be undone and
                your budget data cannot be recovered.
              </Text>
            </View>

            <View style={styles.sheetBtnStack}>
              <PillButton
                label="Permanently delete account"
                variant="danger"
                loading={deleting}
                disabled={deleting}
                onPress={handleConfirmDeleteAccount}
              />
              <PillButton
                label="Keep my account"
                variant="outline"
                disabled={deleting}
                onPress={closeDeleteSheet}
              />
            </View>
          </View>
        )}
      </SettingsSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    ...typography.sectionTitle,
    color: colors.ink,
  },
  headerSpacer: {
    width: 48,
    height: 48,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.ink,
    borderRadius: radii.card,
    padding: spacing.xl,
    elevation: 4,
  },
  profileAvatar: {
    width: 58,
    height: 58,
    borderRadius: radii.pill,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: {
    fontFamily: fontFamily.bold,
    fontSize: 22,
    color: colors.ink,
  },
  profileInfo: {
    flex: 1,
    gap: 2,
  },
  profileName: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    color: colors.white,
    letterSpacing: -0.3,
  },
  profileEmail: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: alpha.white65,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    color: colors.muted,
    marginLeft: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  devTrigger: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  devTriggerText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.muted,
  },
  devBtnWrap: {
    marginTop: spacing.xs,
  },
  devBtnStack: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  permHintRow: {
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  permHintText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  openSettingsBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.lavender,
  },
  openSettingsText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  dangerSectionLabel: {
    color: colors.danger,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.md,
    elevation: 2,
  },
  nameEditor: {
    gap: spacing.md,
  },
  inlineSaveBtn: {
    minHeight: 50,
  },
  divider: {
    height: 1,
    backgroundColor: alpha.ink06,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 54,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  rowSubtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: colors.muted,
  },
  dangerCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.lg,
    borderWidth: 1.5,
    borderColor: alpha.danger18,
    elevation: 2,
  },
  dangerInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  dangerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    backgroundColor: alpha.danger18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    color: colors.danger,
  },
  dangerSubtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.78,
  },
  failedOpRow: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  failedOpError: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.danger,
    lineHeight: 16,
  },
  failedOpActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  syncSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
  },
  syncRetryBtn: {
    backgroundColor: colors.ink,
  },
  syncRetryText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.white,
  },
  syncDiscardBtn: {
    backgroundColor: alpha.danger18,
  },
  syncDiscardText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.danger,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: alpha.ink55,
    justifyContent: 'flex-end',
  },
  sheetDismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    maxHeight: '88%',
    elevation: 16,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink24,
    marginBottom: spacing.xs,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    ...typography.sectionTitle,
    color: colors.ink,
  },
  sheetScrollContent: {
    paddingBottom: spacing.sm,
  },
  sheetForm: {
    gap: spacing.lg,
  },
  sheetHelp: {
    ...typography.body,
    color: colors.muted,
  },
  sheetActionBtn: {
    marginTop: spacing.xs,
  },
  sheetBtnStack: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: alpha.danger18,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.danger,
    lineHeight: 18,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: alpha.danger18,
    borderRadius: radii.md,
    padding: spacing.lg,
  },
  warningBoxText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 19,
    color: colors.danger,
  },
  confirmationBox: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  successCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmationTitle: {
    ...typography.sectionTitle,
    color: colors.ink,
  },
  confirmationText: {
    ...typography.body,
    color: colors.muted,
    textAlign: 'center',
  },
});
