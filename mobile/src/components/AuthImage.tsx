import React, { useEffect, useState } from 'react';
import { Image, ImageProps, View } from 'react-native';

import { SERVER_ORIGIN } from '../api/config';
import { getAccessToken } from '../api/tokens';
import { theme } from '../theme';

/**
 * A photo the server only gives to its owner (crop-history photos): loaded with the farmer's bearer token.
 * `path` is the server path it returned (/api/v1/...).
 */
export function AuthImage({ path, style, ...rest }: Omit<ImageProps, 'source'> & { path: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    getAccessToken().then((t) => alive && setToken(t));
    return () => {
      alive = false;
    };
  }, [path]);

  if (token === undefined) return <View style={[{ backgroundColor: theme.color.surface.sunken }, style]} />;
  return (
    <Image
      {...rest}
      accessibilityIgnoresInvertColors
      source={{ uri: `${SERVER_ORIGIN}${path}`, headers: token ? { Authorization: `Bearer ${token}` } : undefined }}
      style={[{ backgroundColor: theme.color.surface.sunken }, style]}
    />
  );
}
