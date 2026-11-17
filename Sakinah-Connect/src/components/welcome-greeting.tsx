"use client";
import { useT } from "@/lib/client/i18n";

export function WelcomeGreeting({ name }: { name: string }) {
  const { lang } = useT();

  if (lang === "ar") {
    return (
      <h1 className="welcome-greet">
        مرحبًا <span className="welcome-greet-name">{name}</span>،
        <br />
        <span className="welcome-greet-muted">لننجز </span>
        <span className="welcome-greet-accent">
          <span className="welcome-greet-accent-text">أمورًا عظيمة</span>
          <span className="welcome-greet-underline" aria-hidden />
        </span>{" "}
        <span className="welcome-greet-end">اليوم.</span>
      </h1>
    );
  }

  return (
    <h1 className="welcome-greet">
      Hello{" "}
      <span className="welcome-greet-name">{name},</span>
      <br />
      <span className="welcome-greet-muted">Let&apos;s do </span>
      <span className="welcome-greet-accent">
        <span className="welcome-greet-accent-text">great things</span>
        <span className="welcome-greet-underline" aria-hidden />
      </span>{" "}
      <span className="welcome-greet-end">today.</span>
    </h1>
  );
}
