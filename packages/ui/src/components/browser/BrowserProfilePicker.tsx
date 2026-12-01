import React from 'react';
import { Icon } from '@/components/icon/Icon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { dropdownTriggerVariants } from '@/components/ui/dropdown-trigger';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/lib/i18n';
import { MAIN_BROWSER_PROFILE_ID } from './browserProfile';
import { BrowserProfileDeleteDialog } from './BrowserProfileDeleteDialog';

type BrowserProfilePickerProps = {
  profiles: readonly { id: string; name: string }[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: (name: string) => boolean;
  onDelete: (id: string) => Promise<void>;
  layout?: 'toolbar' | 'settings';
};

export function BrowserProfilePicker({ profiles, activeId, onSelect, onCreate, onDelete, layout = 'toolbar' }: BrowserProfilePickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [invalid, setInvalid] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ id: string; name: string } | null>(null);
  const inputId = React.useId();
  const label = (profile: { id: string; name: string }) => profile.id === MAIN_BROWSER_PROFILE_ID
    ? t('contextPanel.browser.profile.main')
    : profile.name;
  const selected = profiles.find((profile) => profile.id === activeId);
  const activeLabel = selected ? label(selected) : t('contextPanel.browser.profile.main');
  const inSettings = layout === 'settings';
  const removable = selected && selected.id !== MAIN_BROWSER_PROFILE_ID ? selected : null;
  const startCreate = () => { setName(''); setInvalid(false); setOpen(true); };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={dropdownTriggerVariants({ className: inSettings ? 'min-w-0 max-w-[28ch]' : 'max-w-32' })}
          aria-label={t('contextPanel.browser.profile.active', { name: activeLabel })}
        >
          <bdi className="truncate">{activeLabel}</bdi>
          <Icon name="arrow-down-s" className="size-3.5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-64 min-w-44 overflow-y-auto">
          <DropdownMenuLabel>{t('contextPanel.browser.profile.title')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={activeId} onValueChange={onSelect}>
            {profiles.map((profile) => (
              <DropdownMenuRadioItem key={profile.id} value={profile.id}>
                <bdi className="max-w-48 truncate">{label(profile)}</bdi>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {!inSettings ? (
            <>
              <DropdownMenuSeparator />
              {removable ? (
                <DropdownMenuItem onClick={() => setDeleting(removable)}>
                  {t('contextPanel.browser.profile.delete.title')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={startCreate}>
                <Icon name="add" aria-hidden="true" />
                {t('contextPanel.browser.profile.create')}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {inSettings ? (
        <>
          <Button variant="outline" size="sm" onClick={startCreate}>
            <Icon name="add" aria-hidden="true" />
            {t('contextPanel.browser.profile.create')}
          </Button>
          <Button variant="outline" size="sm" disabled={!removable} onClick={() => setDeleting(removable)}>
            {t('contextPanel.browser.profile.delete.title')}
          </Button>
        </>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (onCreate(name.trim())) setOpen(false);
            else setInvalid(true);
          }}>
            <DialogHeader>
              <DialogTitle>{t('contextPanel.browser.profile.create')}</DialogTitle>
              <DialogDescription>{t('contextPanel.browser.profile.description')}</DialogDescription>
            </DialogHeader>
            <div className="my-4 grid gap-1.5">
              <label htmlFor={inputId}>{t('contextPanel.browser.profile.name')}</label>
              <Input id={inputId} dir="auto" value={name} maxLength={64} aria-invalid={invalid}
                onChange={(event) => { setName(event.target.value); setInvalid(false); }} />
              {invalid ? <p role="alert" className="text-[var(--status-error-text)]">{t('contextPanel.browser.profile.invalid')}</p> : null}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={!name.trim()}>{t('contextPanel.browser.profile.create')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <BrowserProfileDeleteDialog profile={deleting} onClose={() => setDeleting(null)} onDelete={onDelete} />
    </>
  );
}
