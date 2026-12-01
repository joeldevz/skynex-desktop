import React from 'react';
import { BrowserProfilePicker } from '@/components/browser/BrowserProfilePicker';
import { MAIN_BROWSER_PROFILE_ID } from '@/components/browser/browserProfile';
import { SettingsPageLayout } from '@/components/sections/shared/SettingsPageLayout';
import { SETTINGS_OPTION_STACK_CLASS, SettingsCheckboxRow, SettingsFieldRow, SettingsSection } from '@/components/sections/shared/SettingsSection';
import { deleteDesktopBrowserProfile } from '@/lib/browser/deleteDesktopBrowserProfile';
import { getDesktopBrowserMediaSettings, setDesktopBrowserMediaSettings, type BrowserMediaSettings } from '@/lib/desktop';
import { useI18n } from '@/lib/i18n';
import { reportSettingsSaveState } from '@/lib/persistence';
import { useUIStore } from '@/stores/useUIStore';

export function BrowserProfileSettings() {
  const { t } = useI18n();
  const profiles = useUIStore((state) => state.browserProfiles);
  const activeId = useUIStore((state) => state.activeBrowserProfileId);
  const createProfile = useUIStore((state) => state.createBrowserProfile);
  const [selectedId, setSelectedId] = React.useState(activeId);
  const profileId = profiles.some(({ id }) => id === selectedId) ? selectedId : MAIN_BROWSER_PROFILE_ID;

  return (
    <SettingsPageLayout title={t('contextPanel.mode.browser')} showSaveStatus>
      <SettingsSection
        title={t('contextPanel.browser.profile.title')}
        info={t('contextPanel.browser.profile.description')}
        settingsItem="browser.profiles"
        divider={false}
      >
        <SettingsFieldRow label={t('contextPanel.browser.profile.name')} alignEnd={false} controlClassName="flex-wrap">
          <BrowserProfilePicker
            layout="settings"
            profiles={profiles}
            activeId={profileId}
            onSelect={setSelectedId}
            onCreate={(name) => {
              const profile = createProfile(name);
              if (!profile) return false;
              setSelectedId(profile.id);
              return true;
            }}
            onDelete={deleteDesktopBrowserProfile}
          />
        </SettingsFieldRow>
      </SettingsSection>
      <ProfileMediaSettings key={profileId} profileId={profileId} />
    </SettingsPageLayout>
  );
}

function ProfileMediaSettings({ profileId }: { profileId: string }) {
  const { t } = useI18n();
  const [settings, setSettings] = React.useState<BrowserMediaSettings | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [readFailed, setReadFailed] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    void getDesktopBrowserMediaSettings(profileId).then((value) => {
      if (active) setSettings(value);
    }).catch(() => {
      if (active) setReadFailed(true);
    });
    return () => { active = false; };
  }, [profileId]);

  const change = async (device: keyof BrowserMediaSettings, enabled: boolean) => {
    if (!settings || saving) return;
    setSaving(true);
    reportSettingsSaveState('saving');
    try {
      setSettings(await setDesktopBrowserMediaSettings(profileId, { ...settings, [device]: enabled }));
      reportSettingsSaveState('saved');
    } catch {
      reportSettingsSaveState('error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection title={t('settings.browser.media.title')} settingsItem="browser.media"
      description={t('settings.browser.media.blocked')}>
      {readFailed ? <p role="alert">{t('settings.view.unavailable.title')}</p> : null}
      <div className={SETTINGS_OPTION_STACK_CLASS}>
        <SettingsCheckboxRow label={t('settings.browser.media.camera')} checked={settings?.camera === true}
          disabled={!settings || saving} onChange={(enabled) => void change('camera', enabled)} />
        <SettingsCheckboxRow label={t('settings.browser.media.microphone')} checked={settings?.microphone === true}
          disabled={!settings || saving} onChange={(enabled) => void change('microphone', enabled)} />
      </div>
    </SettingsSection>
  );
}
