"use client";
import { useEffect } from "react";
import { motion, useScroll, useSpring } from "motion/react";
import Lenis from "lenis";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function LandingExperience() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | undefined;
    function configure() {
      lenis?.destroy();
      lenis = undefined;
      if (preference.matches) return;
      lenis = new Lenis({
        autoRaf: true,
        duration: 1.05,
        smoothWheel: true,
        syncTouch: false,
        anchors: true,
        allowNestedScroll: true,
      });
      lenis.on("scroll", ScrollTrigger.update);
    }
    configure();
    preference.addEventListener("change", configure);
    return () => {
      preference.removeEventListener("change", configure);
      lenis?.destroy();
    };
  }, []);
  return (
    <motion.div
      className="pine-scroll-progress"
      aria-hidden="true"
      style={{ scaleX }}
    />
  );
}
