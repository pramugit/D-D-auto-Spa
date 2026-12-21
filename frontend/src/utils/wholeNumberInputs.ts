/**
 * Prices, costs, wages and salaries are whole rupees. Any
 * <input type="number" step="1"> rejects a decimal point (typed or pasted).
 * Payment amounts and stock quantities use step="0.01" and are unaffected:
 * invoice totals include 8% tax, so a payment can legitimately have cents.
 */
function isWholeNumberInput(t: EventTarget | null): t is HTMLInputElement {
  return t instanceof HTMLInputElement && t.type === "number" && t.step === "1";
}

export function installWholeNumberInputGuard() {
  document.addEventListener(
    "keydown",
    (e) => {
      if (isWholeNumberInput(e.target) && [".", ",", "e", "E", "+"].includes(e.key)) e.preventDefault();
    },
    true
  );
  document.addEventListener(
    "paste",
    (e) => {
      if (!isWholeNumberInput(e.target)) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (!/^\d*$/.test(text.trim())) e.preventDefault();
    },
    true
  );
}
