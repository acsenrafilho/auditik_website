import Link from "next/link";

import { trackButtonClick } from "@lib/analytics";
import { SUBS_APARELHOS_ROUTES } from "@lib/routes";

export function TriagemAuditivaCallout({
  trackingName = "blog_callout_triagem",
  section = "triagem_callout",
}: {
  trackingName?: string;
  section?: string;
} = {}) {
  return (
    <aside
      className="mt-12 rounded-3xl border border-blue-50 bg-bg-light-blue px-6 py-5"
      aria-label="Triagem auditiva"
    >
      <p className="text-slate-900 font-bold text-lg">
        Quer uma primeira checagem pelo celular?
      </p>
      <p className="mt-1 text-sm leading-relaxed text-slate-600 md:text-base">
        A triagem auditiva gratuita com o aplicativo hearWHO indica se vale
        procurar um fonoaudiólogo. Se quiser, agende a avaliação presencial na
        Auditik.
      </p>
      <Link
        href={SUBS_APARELHOS_ROUTES.triagemAuditiva}
        onClick={() =>
          trackButtonClick(trackingName, { section })
        }
        className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-auditik-blue px-6 py-3 font-bold text-white transition-colors hover:bg-auditik-dark-blue"
      >
        Ver triagem auditiva
        <span className="material-symbols-outlined text-sm">arrow_forward</span>
      </Link>
    </aside>
  );
}
