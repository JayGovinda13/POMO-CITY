// Endereço público e contato do site (usados em sitemap, robots, metadados e páginas de texto).
// NEXT_PUBLIC_SITE_URL      = domínio próprio, ex.: "https://pomocity.com.br"
// NEXT_PUBLIC_CONTACT_EMAIL = e-mail público de contato (sem ele, o contato é pelo GitHub)

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000")
).replace(/\/+$/, "");

export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "";
export const ISSUES_URL = "https://github.com/JayGovinda13/pomo-city/issues";

/** Páginas de texto, na ordem do menu. */
export const PAGES = [
  { href: "/como-jogar", label: "Como jogar" },
  { href: "/enciclopedia", label: "Enciclopédia" },
  { href: "/pomodoro", label: "Técnica Pomodoro" },
  { href: "/sobre", label: "Sobre e contato" },
  { href: "/privacidade", label: "Privacidade" },
] as const;
