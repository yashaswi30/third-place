/**
 * RootLayout — Persistent shell for all pages.
 *
 * Architecture:
 *   Navbar and Footer render ONCE here and never unmount.
 *   Only the page content (Outlet) is wrapped in AnimatePresence
 *   so page transitions don't affect the navigation chrome.
 *
 * Transition direction:
 *   Home (index 0) → Places (index 1) = slide RIGHT
 *   Places (index 1) → Home (index 0) = slide LEFT
 *   Same page (e.g. refresh)            = no slide, fade only
 */

import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const ROUTE_ORDER: Record<string, number> = {
  "/": 0,
  "/places": 1,
};

export default function RootLayout() {
  const location = useLocation();
  const currentIndex = ROUTE_ORDER[location.pathname] ?? 0;
  const prevIndex = useRef(currentIndex);

  // Compute direction BEFORE updating ref
  const direction =
    currentIndex > prevIndex.current
      ? 1 // navigating right →
      : currentIndex < prevIndex.current
        ? -1 // navigating left ←
        : 0; // same page — fade only

  prevIndex.current = currentIndex;

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, x: direction * 80 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -80 }}
          transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>

      <Footer />
    </div>
  );
}
