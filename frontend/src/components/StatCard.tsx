import { BrandIcon, type IconName } from "@/components/BrandMark";

type StatCardProps = {
  title: string;
  value: string;
  description: string;
  icon: "units" | "products" | "transactions" | "weekly";
  eyebrow?: string;
  highlight?: boolean;
};

const ICON_MAP: Record<StatCardProps["icon"], IconName> = {
  units: "shopping_bag",
  products: "inventory_2",
  transactions: "analytics",
  weekly: "trending_up",
};

export default function StatCard({
  title,
  value,
  description,
  icon,
  highlight = false,
}: StatCardProps) {
  const iconName = ICON_MAP[icon];

  return (
    <article
      className={`h-full rounded-md p-lg flex flex-col justify-between gap-md min-w-0 ${
        highlight ? "dl-surface-accent" : "dl-surface-interactive"
      }`}
    >
      <header className="flex items-center justify-between gap-sm">
        <span
          className={`font-eyebrow text-eyebrow uppercase ${
            highlight ? "text-chart-forecast" : "text-secondary-muted"
          }`}
        >
          {title}
        </span>
        <BrandIcon
          name={iconName}
          className={`h-[18px] w-[18px] ${
            highlight ? "text-chart-forecast" : "text-secondary-muted"
          }`}
        />
      </header>

      <div className="flex flex-col gap-xs min-w-0">
        <span
          className={`font-metric text-metric-lg tabular-nums break-words ${
            highlight ? "text-chart-forecast" : "text-on-surface-elevated"
          }`}
        >
          {value}
        </span>
        <span
          className={`font-body text-body-sm truncate ${
            highlight
              ? "text-chart-forecast font-metric tabular-nums"
              : "text-secondary-muted"
          }`}
          title={description}
        >
          {description}
        </span>
      </div>
    </article>
  );
}
