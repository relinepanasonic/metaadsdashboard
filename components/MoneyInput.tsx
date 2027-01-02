"use client";

import { useLayoutEffect, useRef } from "react";
import { groupThousands, moneyDigits } from "@/lib/format";

// A Rupiah box: shows "Rp 4,500,000" while typing, and gives back plain digits ("4500000").
export default function MoneyInput({
  value,
  onChange,
  placeholder,
  className = "",
}: {
  value: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const digitsAfterCaret = useRef<number | null>(null);
  const shown = value === "" ? "" : groupThousands(Number(value) || 0);

  // Adding separators moves the text, so put the caret back beside the same digit.
  useLayoutEffect(() => {
    const el = ref.current;
    const after = digitsAfterCaret.current;
    digitsAfterCaret.current = null;
    if (!el || after === null || document.activeElement !== el) return;
    let pos = el.value.length;
    for (let left = after; pos > 0 && left > 0; pos--) if (/\d/.test(el.value[pos - 1])) left--;
    el.setSelectionRange(pos, pos);
  });

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">Rp</span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={shown}
        placeholder={placeholder}
        onChange={(e) => {
          const text = e.target.value;
          digitsAfterCaret.current = text.slice(e.target.selectionStart ?? text.length).replace(/\D/g, "").length;
          const pasted = (e.nativeEvent as InputEvent).inputType === "insertFromPaste";
          onChange(moneyDigits(text, pasted).slice(0, 13));
        }}
        className={className}
        style={{ paddingLeft: "2.25rem" }}
      />
    </div>
  );
}
