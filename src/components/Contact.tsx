import { CONTACT_EMAIL, ISSUES_URL } from "@/lib/site";

/** Link de contato: o e-mail configurado ou, sem ele, a página do projeto no GitHub. */
export function Contact() {
  return CONTACT_EMAIL ? (
    <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  ) : (
    <a className="underline" href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
      página do projeto no GitHub
    </a>
  );
}
