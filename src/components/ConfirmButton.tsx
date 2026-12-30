'use client';

import type { ReactNode } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';

interface ConfirmButtonProps {
  title: string;
  /** What is lost. */
  children: ReactNode;
  onConfirm: () => void;
}

/** A delete button that asks first. */
export default function ConfirmButton({ title, children, onConfirm }: ConfirmButtonProps) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger className="btn text-urgent">Delete</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="dialog-shade fixed inset-0 z-30 bg-ink/20" />
        <AlertDialog.Popup className="dialog fixed top-1/2 left-1/2 z-40 w-[min(26rem,calc(100vw-2rem))] -translate-1/2 rounded-xl bg-white p-6 shadow-2xl">
          <AlertDialog.Title className="text-xl font-medium tracking-tight">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-soft">{children}</AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-3">
            <AlertDialog.Close className="btn">Cancel</AlertDialog.Close>
            <AlertDialog.Close className="btn border-urgent bg-urgent text-white hover:border-urgent hover:bg-urgent/90" onClick={onConfirm}>Delete</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
