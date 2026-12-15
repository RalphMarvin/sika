import { Eye, EyeOff } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

export type AuthTextInputRef = React.ComponentRef<typeof TextInput>;

export interface AuthTextFieldProps
  extends Omit<TextInputProps, 'secureTextEntry'> {
  label: string;
  error?: string | null;
  helperText?: string | null;
  isPassword?: boolean;
  disabled?: boolean;
  inputRef?: React.RefObject<AuthTextInputRef | null>;
}

export function AuthTextField({
  label,
  error,
  helperText,
  isPassword = false,
  disabled = false,
  inputRef,
  style,
  ...rest
}: AuthTextFieldProps) {
  const [hidden, setHidden] = useState(isPassword);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          focused && styles.inputWrapFocused,
          error ? styles.inputWrapError : null,
          disabled && styles.inputWrapDisabled,
        ]}
      >
        <TextInput
          ref={inputRef}
          editable={!disabled}
          secureTextEntry={isPassword && hidden}
          placeholderTextColor={colors.muted}
          selectionColor={colors.ink}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          style={[styles.input, style]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setHidden((prev) => !prev)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`}
            android_ripple={{ color: alpha.ink10, borderless: true }}
            style={styles.eyeButton}
          >
            {hidden ? (
              <Eye size={20} color={colors.muted} strokeWidth={2} />
            ) : (
              <EyeOff size={20} color={colors.ink} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
    marginLeft: 4,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    backgroundColor: colors.white,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: alpha.ink10,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
  },
  inputWrapFocused: {
    borderColor: colors.ink,
  },
  inputWrapError: {
    borderColor: colors.danger,
  },
  inputWrapDisabled: {
    opacity: 0.6,
  },
  input: {
    flex: 1,
    minHeight: 50,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.ink,
    paddingVertical: spacing.sm,
    paddingRight: spacing.sm,
  },
  eyeButton: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.danger,
    marginLeft: 4,
  },
  helperText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.muted,
    marginLeft: 4,
  },
});
