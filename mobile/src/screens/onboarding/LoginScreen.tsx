import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  LogIn,
  MessageSquareText,
  TriangleAlert,
  UserPlus,
} from "lucide-react-native";

import { theme } from "../../theme";
import { Button, Text, TextField } from "../../components/primitives";
import { ScreenContainer } from "../../components/ScreenContainer";
import { ScreenTitle } from "../../components/Blocks";
import { Notice } from "../../components/Notice";
import { PasswordField } from "../../components/PasswordField";
import { useFarmStore } from "../../store/farmStore";
import { useAppNavigation } from "../../navigation/useAppNavigation";
import { passwordLogin } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { errorMessageKey } from "../../api/errorMessage";
import { indianMobile } from "../../data/phone";
import { afterLogin } from "./afterLogin";
import { authMethods } from "../../api/authMethods";

/**
 * Mobile number + password, on servers that offer password login (GET /auth/methods; the demo, while SMS codes
 * are not live). Otherwise Welcome's Login opens Verify phone in login mode instead. While testing (methods.name),
 * the first box takes a name or a mobile number: farmers can register with just a name and a password.
 */
export function LoginScreen() {
  const { t } = useTranslation();
  const { navigation, enterApp } = useAppNavigation();
  const storedPhone = useFarmStore((s) => s.phone);
  const update = useFarmStore((s) => s.update);

  const [phone, setPhone] = useState(storedPhone);
  const [password, setPassword] = useState("");
  /** Testing servers: the box takes a name or a number. */
  const [byName, setByName] = useState(false);
  useEffect(() => {
    authMethods().then((m) => setByName(m.name));
  }, []);
  const [busy, setBusy] = useState(false);
  /** Shown under the fields only after the farmer taps Login, not while typing. */
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ key: string; code: string } | null>(
    null,
  );

  function login() {
    const mobile = indianMobile(phone);
    const typed = phone.trim();
    if (byName) setPhoneError(typed ? null : t("login.nameOrPhoneNeeded"));
    else setPhoneError(mobile ? null : t("errors.invalidPhone"));
    setPasswordError(password ? null : t("login.passwordNeeded"));
    if ((byName ? !typed : !mobile) || !password) return;
    setBusy(true);
    setFailure(null);
    passwordLogin(byName ? typed : mobile!, password, mobile)
      .then((res) => {
        update({ phone: mobile ?? "" }); // a name account has no number
        return afterLogin(res, { navigation, enterApp });
      })
      .then((outcome) => {
        if (outcome === "newUser")
          setFailure({ key: "errors.noAccount", code: "no_account" });
      })
      .catch((e) =>
        setFailure({
          key: errorMessageKey(e),
          code: e instanceof ApiError ? e.code : "",
        }),
      )
      .finally(() => setBusy(false));
  }

  /** Registration from the start, with the number already typed in for the account step. */
  function register() {
    const mobile = indianMobile(phone);
    if (mobile) update({ phone: mobile });
    navigation.reset({
      index: 1,
      routes: [{ name: "Welcome" }, { name: "Language" }],
    });
  }

  return (
    <ScreenContainer showBack>
      <ScreenTitle icon={LogIn}>{t("login.title")}</ScreenTitle>
      <Text variant="body" color={theme.color.text.muted}>
        {t(byName ? "login.subtitleName" : "login.subtitle")}
      </Text>

      {byName ? (
        <TextField
          label={t("login.nameOrPhone")}
          required
          error={phoneError}
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            setPhoneError(null);
            setFailure(null);
          }}
          autoComplete="username"
          textContentType="username"
          autoCapitalize="words"
          maxLength={60}
          editable={!busy}
        />
      ) : (
        <TextField
          label={t("verifyPhone.phone")}
          required
          error={phoneError}
          value={phone}
          onChangeText={(v) => {
            setPhone(v.replace(/[^\d+ ]/g, ""));
            setPhoneError(null);
            setFailure(null);
          }}
          autoComplete="tel"
          textContentType="telephoneNumber"
          keyboardType="phone-pad"
          maxLength={15}
          editable={!busy}
        />
      )}
      <PasswordField
        label={t("login.password")}
        required
        error={passwordError}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setPasswordError(null);
          setFailure(null);
        }}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={login}
        editable={!busy}
      />

      <Button
        label={t("login.submit")}
        icon={LogIn}
        loading={busy}
        onPress={login}
      />

      {failure ? (
        <Notice icon={TriangleAlert} message={t(failure.key)} />
      ) : null}
      {failure?.code === "no_account" || failure?.code === "no_account_name" ? (
        <Button
          label={t("login.register")}
          icon={UserPlus}
          variant="secondary"
          onPress={register}
        />
      ) : null}
      {failure?.code === "password_login_disabled" ? (
        <Button
          label={t("login.useSms")}
          icon={MessageSquareText}
          variant="secondary"
          onPress={() => navigation.replace("VerifyPhone", { mode: "login" })}
        />
      ) : null}

      {failure?.code === "no_account" ||
      failure?.code === "no_account_name" ? null : (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            columnGap: theme.spacing.xs,
            marginTop: theme.spacing.sm,
          }}
        >
          <Text variant="body" color={theme.color.text.muted}>
            {t("login.newFarmer")}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={register}
            hitSlop={8}
            style={({ pressed }) => ({
              minHeight: theme.touchTarget.minimum,
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text
              variant="bodyStrong"
              weight="bold"
              color={theme.color.text.link}
              style={{ textDecorationLine: "underline" }}
            >
              {t("login.register")}
            </Text>
          </Pressable>
        </View>
      )}
    </ScreenContainer>
  );
}
