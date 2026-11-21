import React from 'react';
import { Image, ImageProps } from 'react-native';

import { SERVER_ORIGIN } from '../api/config';
import { theme } from '../theme';

/**
 * A private photo from the server (crop-history photos). `path` is the signed link the server returned
 * (/api/v1/...?exp=…&sig=…): it works without the login token, because Android's image loader doesn't send our
 * headers. The link changes once a day; the list is reloaded long before it expires.
 */
export function AuthImage({ path, style, ...rest }: Omit<ImageProps, 'source'> & { path: string }) {
  return (
    <Image
      {...rest}
      accessibilityIgnoresInvertColors
      source={{ uri: `${SERVER_ORIGIN}${path}` }}
      style={[{ backgroundColor: theme.color.surface.sunken }, style]}
    />
  );
}
