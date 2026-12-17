import { demo } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { Badge } from "@/components/ui/badge";

const variant = { live: "default", tested: "secondary", off: "outline" } as const;

/**
 * The idea sheet's checklist, line by line: the official words, what Nod does for it, how real it is today, and the file that
 * proves it. Rows, states and file paths are data in data/demo.json `mustShow`; the words are must.* in messages/*.json.
 */
export async function MustShow() {
  const { t } = await getT();
  return (
    <ol className="border-t border-foreground" data-testid="must-show">
      {demo.mustShow.map((row) => (
        <li key={row.id} className="grid gap-x-10 gap-y-3 border-b py-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="min-w-0">
            <p className="text-lg font-semibold">
              <q>{t(`must.${row.id}`)}</q>
            </p>
            <Badge className="mt-3" variant={variant[row.state as keyof typeof variant] ?? "outline"}>
              {t(`must.state.${row.state}`)}
            </Badge>
          </div>
          <div className="min-w-0">
            <p>{t(`must.${row.id}How`)}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("must.proof")}{" "}
              {row.evidence.map((file, i) => (
                <span key={file}>
                  {i > 0 && ", "}
                  <code className="font-mono break-all">{file}</code>
                </span>
              ))}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
