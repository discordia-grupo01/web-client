"use client";

import {
  PUSH_ACCOUNT_HINT,
  PUSH_ACCOUNT_LABEL,
  PUSH_ACCOUNT_OFF_NOTE,
  PUSH_DISABLE_BROWSER_LABEL,
  PUSH_DISABLE_DEVICE_LABEL,
  PUSH_ENABLE_BROWSER_LABEL,
  PUSH_ENABLE_DEVICE_LABEL,
  PUSH_PERMISSION_DENIED,
  PUSH_THIS_BROWSER_OFF,
  PUSH_THIS_BROWSER_ON,
  PUSH_THIS_BROWSER_TITLE,
  PUSH_THIS_DEVICE_TITLE,
  PUSH_UNSUPPORTED,
} from "@discordia/client-shared";

import { Bell, BellOff } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { Button } from "@/components/ui/Button";
import { FormAlert } from "@/components/ui/FormAlert";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { SettingsCard } from "@/components/ui/settings/SettingsCard";
import { SettingsGroup } from "@/components/ui/settings/SettingsGroup";
import { SettingsRow } from "@/components/ui/settings/SettingsRow";
import { SettingsSection } from "@/components/ui/settings/SettingsSection";
import { Switch } from "@/components/ui/Switch";

const BROWSER_TEXTS = {
  title: PUSH_THIS_BROWSER_TITLE,
  on: PUSH_THIS_BROWSER_ON,
  off: PUSH_THIS_BROWSER_OFF,
  enable: PUSH_ENABLE_BROWSER_LABEL,
  disable: PUSH_DISABLE_BROWSER_LABEL,
};

const DEVICE_TEXTS = {
  title: PUSH_THIS_DEVICE_TITLE,
  on: "Este dispositivo muestra notificaciones.",
  off: "Este dispositivo no muestra notificaciones.",
  enable: PUSH_ENABLE_DEVICE_LABEL,
  disable: PUSH_DISABLE_DEVICE_LABEL,
};

export function PushSettings() {
  const { user } = useAuth();
  const push = usePushNotifications(user ? String(user.id) : null);
  const isAccountOff = push.accountEnabled === false;
  const texts = push.isDesktop ? DEVICE_TEXTS : BROWSER_TEXTS;
  const isLoading =
    (push.accountEnabled === null && !push.error) ||
    push.browserStatus === "loading";

  if (isLoading) {
    return (
      <SettingsSection>
        <LoadingSpinner />
      </SettingsSection>
    );
  }

  return (
    <SettingsSection>
      <div className="flex flex-col gap-6">
        <FormAlert message={push.error ?? undefined} />

        <SettingsCard>
          <SettingsRow
            label={
              <span className="flex items-center gap-2">
                {isAccountOff ? (
                  <BellOff size={16} className="text-content-subtle shrink-0" />
                ) : (
                  <Bell size={16} className="text-content-subtle shrink-0" />
                )}
                {PUSH_ACCOUNT_LABEL}
              </span>
            }
            hint={PUSH_ACCOUNT_HINT}
            control={
              <Switch
                checked={push.accountEnabled === true}
                label={PUSH_ACCOUNT_LABEL}
                disabled={push.accountEnabled === null}
                onChange={(next) => void push.setAccountEnabled(next)}
              />
            }
          />
        </SettingsCard>

        <SettingsGroup label={texts.title}>
          <SettingsCard className="py-4">
            {push.browserStatus === "unsupported" ? (
              <p className="text-content-muted text-sm">{PUSH_UNSUPPORTED}</p>
            ) : push.browserStatus === "denied" ? (
              <p className="text-content-muted text-sm">
                {PUSH_PERMISSION_DENIED}
              </p>
            ) : (
              <>
                <p className="text-content-muted mb-3 text-sm">
                  {push.browserStatus === "on" ? texts.on : texts.off}
                </p>
                <Button
                  type="button"
                  className="w-auto px-4 py-2"
                  disabled={push.isBusy || push.browserStatus === "loading"}
                  onClick={() =>
                    void (push.browserStatus === "on"
                      ? push.disableBrowser()
                      : push.enableBrowser())
                  }
                >
                  {push.browserStatus === "on" ? texts.disable : texts.enable}
                </Button>
                {isAccountOff &&
                !push.isDesktop &&
                push.browserStatus === "on" ? (
                  <p className="text-content-subtle mt-3 text-xs">
                    {PUSH_ACCOUNT_OFF_NOTE}
                  </p>
                ) : null}
              </>
            )}
          </SettingsCard>
        </SettingsGroup>
      </div>
    </SettingsSection>
  );
}
