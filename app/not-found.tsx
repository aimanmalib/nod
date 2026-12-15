import Link from "next/link";
import { getT } from "@/lib/i18n-server";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="mx-auto max-w-content px-5 py-section sm:px-8">
      <h1 className="text-3xl font-bold tracking-display">{t("notFound.title")}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{t("notFound.lead")}</p>
      <Button asChild size="lg" className="mt-8">
        <Link href="/" prefetch={false}>{t("notFound.home")}</Link>
      </Button>
    </main>
  );
}
