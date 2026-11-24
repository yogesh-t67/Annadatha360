import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react-native';

import { theme } from '../theme';
import { FieldLabel, TextField, TextFieldProps } from './primitives';

/** Password box with an eye button that shows or hides what was typed (farmers often mistype on small keys). */
export function PasswordField({ label, required, error, ...rest }: Omit<TextFieldProps, 'secureTextEntry'>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <View style={{ gap: theme.spacing.xs }}>
      {label ? <FieldLabel label={label} required={required} /> : null}
      <View>
        <TextField
          accessibilityLabel={[label, error].filter(Boolean).join(', ')}
          error={error}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? 'login.hidePassword' : 'login.showPassword')}
          onPress={() => setVisible((v) => !v)}
          hitSlop={4}
          style={({ pressed }) => ({
            position: 'absolute',
            top: 0,
            right: 0,
            width: theme.touchTarget.field,
            height: theme.touchTarget.field,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.md,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
        </Pressable>
      </View>
    </View>
  );
}
