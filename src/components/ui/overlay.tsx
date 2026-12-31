"use client";
import { X } from "lucide-react";
import { Dialog, DropdownMenu } from "radix-ui";
import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from "react";
import { Button, cx, Field, Input, Textarea } from "./kit";

/* ----------------------------------------------------------------- Dialogs */
/*
 * Escape inside an open dropdown list must close the list, not the dialog around it. Dialogs watch for
 * Escape on the document, so it is stopped at the window and the browser closes the list itself.
 */
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.target instanceof HTMLOptionElement) event.stopPropagation();
  }, true);
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({ open, onClose, title, description, children, footer, wide }: DialogProps & { wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-overlay backdrop-blur-[2px]" />
        <Dialog.Content
          className={cx(
            "fixed inset-x-3 top-[6vh] z-50 mx-auto flex max-h-[88vh] animate-rise flex-col rounded-2xl border border-line bg-surface shadow-pop",
            wide ? "max-w-3xl" : "max-w-lg",
          )}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <header className="flex items-start gap-3 px-5 pt-5 pb-3">
            <div>
              <Dialog.Title className="text-lg font-semibold tracking-tight">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-sm text-subtle">{description}</Dialog.Description>}
            </div>
            <Dialog.Close className="ml-auto rounded-lg p-1.5 text-subtle hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </Dialog.Close>
          </header>
          <div className="scrollbar-thin overflow-y-auto px-5 pb-5">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Right-hand panel on desktop, full-screen sheet on small displays. */
export function Drawer({ open, onClose, title, children, header, side = "right" }: DialogProps & {
  header?: ReactNode; side?: "left" | "right";
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cx(
            "fixed inset-y-0 z-40 flex flex-col border-line bg-surface shadow-pop",
            side === "right" ? "right-0 w-full animate-slide-in border-l sm:max-w-xl" : "left-0 w-72 animate-fade-in border-r",
          )}
        >
          <header className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Dialog.Title className={header ? "sr-only" : "text-base font-semibold"}>{title}</Dialog.Title>
            {header}
            <Dialog.Close className="ml-auto rounded-lg p-1.5 text-subtle hover:bg-surface-2" aria-label="Close">
              <X className="size-5" />
            </Dialog.Close>
          </header>
          <div className="scrollbar-thin flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ------------------------------------------------------------------- Menus */
export function Menu({ trigger, children, align = "end" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          className="z-[60] max-h-[60vh] min-w-44 animate-rise overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ children, onSelect, danger }: { children: ReactNode; onSelect: () => void; danger?: boolean }) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className={cx(
        "flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2",
        danger && "text-danger",
      )}
    >
      {children}
    </DropdownMenu.Item>
  );
}

export const MenuSeparator = () => <DropdownMenu.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-semibold text-subtle">{children}</DropdownMenu.Label>
);

/* ------------------------------------------------- Confirm / reason prompt */
export interface AskField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "date";
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
}

interface AskOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  danger?: boolean;
  fields?: AskField[];
}

type Answer = Record<string, string> | null;
const AskContext = createContext<(options: AskOptions) => Promise<Answer>>(async () => null);

/** `await ask({...})` resolves to the field values, or null when cancelled. */
export const useAsk = () => useContext(AskContext);

export function AskProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(AskOptions & { resolve: (a: Answer) => void }) | null>(null);

  const ask = useCallback(
    (options: AskOptions) => new Promise<Answer>((resolve) => setState({ ...options, resolve })),
    [],
  );

  const close = (answer: Answer) => {
    state?.resolve(answer);
    setState(null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    close(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
  };

  return (
    <AskContext.Provider value={ask}>
      {children}
      {state && (
        <Modal open onClose={() => close(null)} title={state.title} description={state.description}>
          <form onSubmit={submit} className="space-y-3">
            {state.fields?.map((f) => (
              <Field key={f.name} label={f.label}>
                {f.type === "textarea" ? (
                  <Textarea name={f.name} required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} autoFocus />
                ) : (
                  <Input name={f.name} type={f.type ?? "text"} required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} />
                )}
              </Field>
            ))}
            <div className="flex justify-end gap-2 pt-1">
              <Button onClick={() => close(null)}>Cancel</Button>
              <Button type="submit" variant={state.danger ? "danger" : "primary"}>{state.confirmLabel ?? "Confirm"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </AskContext.Provider>
  );
}
