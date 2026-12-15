import { router } from 'expo-router';
import { AlertCircle, ArrowLeft } from 'lucide-react-native';
import React, { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import {
  getPasswordStrength,
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from '@/lib/authValidation';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

export default function SignUpScreen() {
  const insets = useSafeAreaInsets();
  const { signUp } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
  });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emailRef = useRef<AuthTextInputRef | null>(null);
  const passwordRef = useRef<AuthTextInputRef | null>(null);
  const confirmRef = useRef<AuthTextInputRef | null>(null);

  const nameError =
    touched.name || submitted ? validateName(name) : null;
  const emailError =
    touched.email || submitted ? validateEmail(email) : null;
  const passwordError =
    touched.password || submitted ? validatePassword(password) : null;
  const confirmError =
    touched.confirmPassword || submitted
      ? validateConfirmPassword(password, confirmPassword)
      : null;

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const strengthColor =
    strength.level === 'strong'
      ? colors.success
      : strength.level === 'good'
        ? colors.lime
        : strength.level === 'fair'
          ? colors.lavender
          : colors.danger;

  const handleSubmit = async () => {
    setSubmitted(true);
    setFormError(null);

    const errName = validateName(name);
    const errEmail = validateEmail(email);
    const errPass = validatePassword(password);
    const errConfirm = validateConfirmPassword(password, confirmPassword);

    if (errName || errEmail || errPass || errConfirm) {
      return;
    }

    setSubmitting(true);
    try {
      await signUp(name, email, password);
    } catch (error) {
      setFormError(
        getAuthErrorMessage(
          error,
          'Unable to create your account. Please try again.',
        ),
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
          <Text style={styles.title}>Create your{'\n'}Sika account</Text>
          <Text style={styles.subtitle}>
            Sync your monthly budgets and repeating items across devices.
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
            label="Full name"
            placeholder="Ama Mensah"
            value={name}
            onChangeText={(val) => {
              setName(val);
              if (formError) setFormError(null);
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
            error={nameError}
            disabled={submitting}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            onSubmitEditing={() => emailRef.current?.focus()}
          />

          <AuthTextField
            inputRef={emailRef}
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

          <View style={styles.passwordGroup}>
            <AuthTextField
              inputRef={passwordRef}
              label="Password"
              placeholder="At least 8 characters"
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
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
            />

            {/* Live password strength hint */}
            <View style={styles.strengthBlock}>
              <View style={styles.strengthBars}>
                {[1, 2, 3, 4].map((segment) => (
                  <View
                    key={segment}
                    style={[
                      styles.strengthBar,
                      strength.score >= segment && {
                        backgroundColor: strengthColor,
                      },
                    ]}
                  />
                ))}
              </View>
              <View style={styles.strengthMeta}>
                {strength.label ? (
                  <Text style={styles.strengthLabel}>{strength.label}</Text>
                ) : null}
                <Text style={styles.strengthHint} numberOfLines={2}>
                  {strength.hint}
                </Text>
              </View>
            </View>
          </View>

          <AuthTextField
            inputRef={confirmRef}
            label="Confirm password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChangeText={(val) => {
              setConfirmPassword(val);
              if (formError) setFormError(null);
            }}
            onBlur={() =>
              setTouched((prev) => ({ ...prev, confirmPassword: true }))
            }
            error={confirmError}
            disabled={submitting}
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />
        </View>

        <View style={styles.footer}>
          <PillButton
            label="Create account"
            variant="ink"
            loading={submitting}
            disabled={submitting}
            onPress={handleSubmit}
          />

          <Pressable
            onPress={() => router.replace('/(auth)/sign-in')}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Already have an account? Sign in"
            style={styles.switchLink}
          >
            <Text style={styles.switchText}>
              Already have an account?{' '}
              <Text style={styles.switchTextBold}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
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
  passwordGroup: {
    gap: spacing.sm,
  },
  strengthBlock: {
    gap: 6,
    paddingHorizontal: 4,
  },
  strengthBars: {
    flexDirection: 'row',
    gap: 6,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink10,
  },
  strengthMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  strengthLabel: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.ink,
  },
  strengthHint: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.muted,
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
});
