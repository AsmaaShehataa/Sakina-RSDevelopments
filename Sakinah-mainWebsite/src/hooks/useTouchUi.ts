"use client";

import { useEffect, useState } from "react";

/** True on phones and tablets, where hover never fires. */
export function useTouchUi() {
  const [touchUi, setTouchUi] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(hover: none), (pointer: coarse)");
    const update = () => setTouchUi(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return touchUi;
}
