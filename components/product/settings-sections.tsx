import { CONFIG_FILES, activeProperty, settings } from "@/src/config/load";
import { escalationTypes } from "@/src/config/schema";
import type { T } from "@/lib/i18n";
import { Fact, Fields, Group, Priority } from "@/components/product/settings-parts";

// /settings, read only. Every value on this page comes from config/ through src/config/load.ts.

export function RulesGroup({ t }: { t: T }) {
  const { property, file } = activeProperty();
  return (
    <Group id="rules" title={t("settings.rules.title")} lead={t("settings.rules.lead")} files={[CONFIG_FILES.escalation, file]}>
      <ul className="divide-y border-y">
        {escalationTypes.map((type) => {
          const rule = settings.escalation.types[type];
          return (
            <li key={type} className="grid gap-3 py-4" data-testid={`rule-${type}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold">{t(`settings.types.${type}`)}</h3>
                <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  <Priority level={rule.priority} />
                  {rule.raise && <Priority level={rule.raise.to} />}
                </span>
              </div>
              <p lang="en" className="max-w-prose text-sm">{property.clauses[type]}</p>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="text-muted-foreground">{t("settings.rules.needs")}</dt>
                <dd><Fields names={rule.required} /></dd>
                {rule.raise && (
                  <>
                    <dt className="text-muted-foreground">{t("settings.rules.priority")}</dt>
                    <dd>{t("settings.rules.raise", { to: rule.raise.to, field: rule.raise.field, values: rule.raise.in.join(", ") })}</dd>
                  </>
                )}
                {rule.auto === null && (
                  <>
                    <dt className="text-muted-foreground">{t("settings.rules.alone")}</dt>
                    <dd>{t("settings.rules.never")}</dd>
                  </>
                )}
                {rule.offers.length > 0 && (
                  <>
                    <dt className="text-muted-foreground">{t("settings.rules.offers")}</dt>
                    <dd>
                      <ul className="grid gap-0.5">
                        {rule.offers.map((o) => (
                          <li key={o}>{t(`settings.offers.${o}`)}</li>
                        ))}
                      </ul>
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">{t("settings.rules.silence")}</dt>
                <dd>{t(`settings.expire.${rule.on_expire}`)}</dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </Group>
  );
}

export function LadderGroup({ t }: { t: T }) {
  const { sla } = settings.nod;
  const ladders = [
    { key: "normal", steps: sla.ladder },
    { key: "safety", steps: sla.ladder_p0 },
  ] as const;
  return (
    <Group id="ladder" title={t("settings.ladder.title")} lead={t("settings.ladder.lead")} files={[CONFIG_FILES.nod]}>
      <div className="grid gap-8 sm:grid-cols-2">
        {ladders.map(({ key, steps }) => (
          <div key={key}>
            <h3 className="flex items-center gap-2 font-semibold">
              {key === "safety" && <Priority level="P0" />}
              {t(`settings.ladder.${key}`)}
            </h3>
            <ol className="mt-3 border-l border-foreground">
              {steps.map((s) => (
                <li key={`${s.at_min}-${s.action}`} className="relative grid grid-cols-[7ch_minmax(0,1fr)] gap-3 py-2 pl-4">
                  <span aria-hidden className="absolute top-4 -left-1 size-2 rounded-full bg-foreground" />
                  <span className="font-mono text-sm font-semibold tabular-nums">{t("settings.ladder.minute", { n: s.at_min })}</span>
                  <span>{t(`settings.actions.${s.action}`)}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        {t("settings.ladder.hours", { from: sla.office_hours.from, to: sla.office_hours.to, tz: sla.office_hours.timezone })}
      </p>
    </Group>
  );
}

export function PropertyGroup({ t }: { t: T }) {
  const { property: p, file } = activeProperty();
  const money = (n: number) => `${p.currency_symbol}${n.toLocaleString("en-IN")}`;
  const others = Object.values(settings.properties).filter((o) => o.id !== p.id);
  return (
    <Group
      id="property"
      title={t("settings.property.title")}
      lead={t("settings.property.lead", { name: p.name, city: p.city })}
      files={[file, ...others.map((o) => CONFIG_FILES.property(o.id))]}
    >
      <dl>
        <Fact label={t("settings.property.active")} value={p.name} />
        <Fact label={t("settings.property.roomCount")} value={String(p.rooms.length)} />
        {p.room_types.map((rt) => (
          <Fact key={rt.id} label={rt.name} value={t("settings.property.perNight", { price: money(rt.night_rate) })} />
        ))}
        <Fact label={t("settings.property.checkin", { checkin: p.times.checkin, checkout: p.times.checkout })} value={p.timezone} />
        <Fact label={t("settings.property.emergency")} value={p.emergency.national_line} />
        {others.map((o) => (
          <Fact key={o.id} label={t("settings.property.inactive")} value={`${o.name}, ${o.city}`} />
        ))}
      </dl>
    </Group>
  );
}
