"use client";

import { XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useApiErrorText, type ApiErrorBody } from "@/lib/use-api-error-text";

// Reject a waiting slip with a short reason the coach will see (owner, 25 Nov 2026; sql/105).
// The team keeps waiting and the coach sends a new slip; rejecting the whole team is the other
// button, and it is final.
const MAX_REASON = 200;

export default function RejectPaymentButton({ paymentId }: { paymentId: string }) {
  const t = useTranslations("approval");
  const router = useRouter();
  const errorText = useApiErrorText();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async () => {
    if (saving || !reason.trim()) return;
    setSaving(true);
    setMessage("");
    const response = await fetch(`/api/payments/${encodeURIComponent(paymentId)}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    }).catch(() => null);
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as ApiErrorBody;
      setMessage(errorText(data, t("rejectFailed")));
      setSaving(false);
      return;
    }
    router.refresh();
  };

  if (!open) {
    return (
      <button className="ui-btn ui-btn-ghost" onClick={() => setOpen(true)} type="button">
        <XCircle size={18} aria-hidden="true" /> {t("rejectSlip")}
      </button>
    );
  }

  return (
    <div className="gp-stack">
      <label className="gp-field od-reason">
        <span>{t("rejectReasonLabel")}</span>
        <textarea
          maxLength={MAX_REASON}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t("rejectReasonPlaceholder")}
          rows={2}
          className="gp-input"
          value={reason}
        />
      </label>
      <div className="od-buttons">
        <button className="ui-btn ui-btn-ghost" disabled={saving} onClick={() => { setOpen(false); setMessage(""); }} type="button">{t("cancel")}</button>
        <button className="ui-btn ui-btn-primary is-danger" disabled={saving || !reason.trim()} onClick={submit} type="button">{saving ? t("working") : t("rejectSubmit")}</button>
      </div>
      {message ? <p role="alert" className="od-message">{message}</p> : null}
    </div>
  );
}
