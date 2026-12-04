import Link from "next/link";

import { trackButtonClick } from "@lib/analytics";
import { SUBS_APARELHOS_ROUTES } from "@lib/routes";

export function TriagemAuditivaFooter() {
  return (
    <footer className="border-t border-blue-50 bg-bg-light-blue">
      <div className="container-wide flex flex-col items-start gap-3 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
          Quer uma primeira checagem pelo celular? A triagem auditiva gratuita
          com o hearWHO indica se vale procurar um fonoaudiólogo.
        </p>
        <Link
          href={SUBS_APARELHOS_ROUTES.triagemAuditiva}
          onClick={() =>
            trackButtonClick("footer_triagem", { section: "footer" })
          }
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-auditik-blue"
        >
          Triagem auditiva
          <span className="material-symbols-outlined ml-1 text-sm">
            arrow_forward
          </span>
        </Link>
      </div>
    </footer>
  );
}
