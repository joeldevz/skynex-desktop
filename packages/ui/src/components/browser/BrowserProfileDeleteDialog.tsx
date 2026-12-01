import React from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';

export function BrowserProfileDeleteDialog({ profile, onClose, onDelete }: {
  profile: { id: string; name: string } | null;
  onClose: () => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [profile]);
  return (
    <Dialog open={profile !== null} onOpenChange={(value) => { if (!value && !pending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('contextPanel.browser.profile.delete.title')}</DialogTitle>
          <DialogDescription>{t('contextPanel.browser.profile.delete.description', { name: profile?.name ?? '' })}</DialogDescription>
        </DialogHeader>
        {failed ? <p role="alert" className="text-[var(--status-error-text)]">{t('contextPanel.browser.profile.delete.failed')}</p> : null}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>{t('gitView.common.cancel')}</Button>
          <Button variant="destructive" disabled={pending} onClick={() => {
            if (!profile || pending) return;
            setPending(true);
            setFailed(false);
            void onDelete(profile.id).then(onClose).catch(() => setFailed(true)).finally(() => setPending(false));
          }}>{t('sidebarFilesTree.dialog.delete.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
