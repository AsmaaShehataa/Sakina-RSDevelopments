"use client";

import { ViewTransition } from "react";

/** Soft rise/fade between routes (View Transitions API via React 19). */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition
      enter={{ "nav-forward": "nav-forward", "nav-back": "page-fade", default: "page-fade" }}
      exit={{ "nav-forward": "nav-forward", "nav-back": "page-fade", default: "page-fade" }}
      default="page-fade"
    >
      {children}
    </ViewTransition>
  );
}
