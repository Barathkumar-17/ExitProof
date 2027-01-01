import type { Item } from "../items";

export function Warnings({ item }: { item: Item }) {
  return <>{item.warnings.map((warning) => <span key={warning} className="block font-bold text-unknown">Warning: {warning}</span>)}</>;
}
