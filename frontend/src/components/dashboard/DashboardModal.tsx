import React from 'react';
import { Modal } from '../ui/Modal';

export function DashboardModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle} maxWidth={maxWidth}>
      {children}
    </Modal>
  );
}
