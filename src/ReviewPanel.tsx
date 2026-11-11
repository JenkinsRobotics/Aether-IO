import { AetherIcon, type AetherIconName } from "@aether/ui";
import type { ReviewItem } from "./review";

const ICON: Record<ReviewItem["level"], AetherIconName> = { error: "status-error", warning: "status-error", info: "info", pass: "status-ok" };
/** The design review as a findings list: errors first, passes last. */
export function ReviewPanel({ items }: { items: ReviewItem[] }) {
  return (
    <ul className="io-wiring-findings">
      {items.map((x, i) => (
        <li key={i} data-level={x.level === "error" || x.level === "warning" ? "warning" : x.level === "pass" ? "ok" : "info"}>
          <AetherIcon name={ICON[x.level]} /><span><b>{x.area}</b> · {x.message}</span>
        </li>
      ))}
    </ul>
  );
}
export const reviewCount = (items: ReviewItem[]) => items.filter((x) => x.level === "error" || x.level === "warning").length;
