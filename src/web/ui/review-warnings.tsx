import type { Item } from "../items";

export function Warnings({ item }: { item: Item }) {
  return <>{item.warnings.map((warning) => <span key={warning} className="mt-1 block text-sm text-unknown">Warning: {warning}</span>)}</>;
}
