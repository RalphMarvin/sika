import { router } from 'expo-router';
import { AlertCircle, ArrowLeft, CheckCircle2, X } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AuthTextField,
  type AuthTextInputRef,
} from '@/components/AuthTextField';
import { IconButton } from '@/components/IconButton';
import { PillButton } from '@/components/PillButton';
import { useAuth } from '@/contexts/AuthContext';
import { getAuthErrorMessage } from '@/lib/authErrors';
import { validateEmail } from '@/lib/authValidation';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

function ForgotPasswordSheet({
  visible,
  initialEmail,
  onClose,
}: {
  visible: boolean;
  initialEmail: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { sendPasswordReset } = useAuth();
  const [resetEmail, setResetEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    setError(null);
    const validationErr = validateEmail(resetEmail);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSending(true);
    try {
      await sendPasswordReset(resetEmail);
      setSent(true);
    } catch (err) {
      setError(
        getAuthErrorMessage(
          err,
          'Unable to send password reset email. Please try again.',
        ),
      );
    } finally {
      setSending(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.sheetDismiss}
          onPress={onClose}
          accessibilityLabel="Close password reset sheet"
        />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Reset password</Text>
            <IconButton
              variant="ghost"
              size={48}
              accessibilityLabel="Close"
              onPress={onClose}
            >
              <X size={20} color={colors.ink} />
            </IconButton>
          </View>

          {sent ? (
            <View style={styles.resetSuccess}>
              <View style={styles.successCircle}>
                <CheckCircle2 size={28} color={colors.ink} strokeWidth={2.2} />
              </View>
              <Text style={styles.resetSuccessTitle}>Check your inbox</Text>
              <Text style={styles.resetSuccessBody}>
                If an account exists for {resetEmail.trim()}, we sent a password
                reset link. Follow the link to choose a new password.
              </Text>
              <PillButton
                label="Back to sign in"
                variant="ink"
                onPress={onClose}
                style={styles.sheetBtn}
              />
            </View>
          ) : (
            <View style={styles.sheetBody}>
              <Text style={styles.sheetSubtitle}>
                Enter the email address for your Sika account and we will send
                you a link to reset your password.
              </Text>

              <AuthTextField
                label="Email"
                placeholder="ama@example.com"
                value={resetEmail}
                onChangeText={(val) => {
                  setResetEmail(val);
                  if (error) setError(null);
                }}
                error={error}
                disabled={sending}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="done"
                onSubmitEditing={handleSend}
              />

              <PillButton
                label="Send reset link"
                variant="ink"
                loading={sending}
                disabled={sending}
                onPress={handleSend}
                style={styles.sheetBtn}
              />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showForgotSheet, setShowForgotSheet] = useState(false);

  const passwordRef = useRef<AuthTextInputRef | null>(null);

  const emailError = touched.email || submitted ? validateEmail(email) : null;
  const passwordError =
    (touched.password || submitted) && password.length === 0
      ? 'Password is required.'
      : null;

  const handleSubmit = async () => {
    setSubmitted(true);
    setFormError(null);

    const errEmail = validateEmail(email);
    const errPass = password.length === 0 ? 'Password is required.' : null;
    if (errEmail || errPass) {
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (error) {
      setFormError(
        getAuthErrorMessage(error, 'Unable to sign in. Please try again.'),
      );
    } finally {
      setSubmitting(false);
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
        <View style={styles.header}>
          <IconButton
            variant="white"
            accessibilityLabel="Go back"
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(auth)');
              }
            }}
          >
            <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
          </IconButton>
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.title}>Welcome{'\n'}back</Text>
          <Text style={styles.subtitle}>
            Sign in to pick up your monthly budget right where you left off.
          </Text>
        </View>

        {formError ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <AlertCircle size={18} color={colors.danger} strokeWidth={2.2} />
            <Text style={styles.errorBannerText}>{formError}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <AuthTextField
            label="Email"
            placeholder="ama@example.com"
            value={email}
            onChangeText={(val) => {
              setEmail(val);
              if (formError) setFormError(null);
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
            error={emailError}
            disabled={submitting}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />

          <AuthTextField
            inputRef={passwordRef}
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChangeText={(val) => {
              setPassword(val);
              if (formError) setFormError(null);
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
            error={passwordError}
            disabled={submitting}
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />

          <Pressable
            onPress={() => setShowForgotSheet(true)}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Forgot password"
            style={styles.forgotBtn}
          >
            <Text style={styles.forgotText}>Forgot password?</Text>
          </Pressable>
        </View>

        <View style={styles.footer}>
          <PillButton
            label="Sign in"
            variant="ink"
            loading={submitting}
            disabled={submitting}
            onPress={handleSubmit}
          />

          <Pressable
            onPress={() => router.replace('/(auth)/sign-up')}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="New to Sika? Create an account"
            style={styles.switchLink}
          >
            <Text style={styles.switchText}>
              New to Sika?{' '}
              <Text style={styles.switchTextBold}>Create account</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      <ForgotPasswordSheet
        key={showForgotSheet ? `open-${email}` : 'closed'}
        visible={showForgotSheet}
        initialEmail={email}
        onClose={() => setShowForgotSheet(false)}
      />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleBlock: {
    gap: spacing.sm,
  },
  title: {
    ...typography.screenTitle,
    color: colors.ink,
  },
  subtitle: {
    ...typography.body,
    color: colors.muted,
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
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.lg,
    elevation: 2,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    marginTop: -spacing.sm,
  },
  forgotText: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  footer: {
    gap: spacing.md,
  },
  switchLink: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: colors.muted,
  },
  switchTextBold: {
    fontFamily: fontFamily.bold,
    color: colors.ink,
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
    gap: spacing.md,
    elevation: 16,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink24,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    ...typography.sectionTitle,
    color: colors.ink,
  },
  sheetSubtitle: {
    ...typography.body,
    color: colors.muted,
  },
  sheetBody: {
    gap: spacing.lg,
  },
  sheetBtn: {
    marginTop: spacing.xs,
  },
  resetSuccess: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  successCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetSuccessTitle: {
    ...typography.sectionTitle,
    color: colors.ink,
  },
  resetSuccessBody: {
    ...typography.body,
    color: colors.muted,
    textAlign: 'center',
  },
});
