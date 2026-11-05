import React, { useState } from 'react';
import { TextInput, TextInputProps, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { resolveFontFamily, theme } from '../../theme';
import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  /** Omit for a label-less field; accessibilityLabel then falls back to placeholder. */
  label?: string;
  /** Adds a red * after the label (and "required" for screen readers). */
  required?: boolean;
  /** Shown in red under the field, and the border turns red. */
  error?: string | null;
}

export function TextField({ label, required, error, multiline, ...rest }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const { t, i18n } = useTranslation();

  return (
    <View style={{ gap: theme.spacing.xs }}>
      {label ? <FieldLabel label={label} required={required} /> : null}
      <TextInput
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholderTextColor={theme.color.text.tertiary}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={[label ?? rest.placeholder, required ? t('common.required') : null, error].filter(Boolean).join(', ')}
        style={{
          // Single-line fields start at the field height (room for Telugu's taller letters) so they match in
          // both languages, and grow rather than clip when the farmer enlarges text.
          ...(multiline
            ? { minHeight: 110, paddingVertical: theme.spacing.sm }
            : { minHeight: theme.touchTarget.field, paddingVertical: theme.spacing.xxs }),
          borderWidth: error ? 2 : 1.5,
          borderColor: error ? theme.color.status.dangerText : focused ? theme.color.border.focus : theme.color.border.input,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing.md,
          backgroundColor: theme.color.surface.base,
          color: theme.color.text.primary,
          fontFamily: resolveFontFamily(i18n.language, 'medium'),
          fontSize: theme.typography.label.fontSize,
        }}
        {...rest}
      />
      <FieldError error={error} />
    </View>
  );
}

/** Field label with an optional red * for required fields. Shared by TextField and SelectField. */
export function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <Text variant="bodyStrong" color={theme.color.text.secondary}>
      {label}
      {required ? <Text variant="bodyStrong" color={theme.color.status.dangerText}>{' *'}</Text> : null}
    </Text>
  );
}

/** Red message under a field; renders nothing without an error. */
export function FieldError({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <Text variant="body" weight="semibold" color={theme.color.status.dangerText} accessibilityLiveRegion="polite">
      {error}
    </Text>
  );
}
