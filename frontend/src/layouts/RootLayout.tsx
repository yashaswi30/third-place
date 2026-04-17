/**
 * RootLayout — Persistent shell for all pages.
 *
 * Architecture:
 *   Navbar and Footer render ONCE here and never unmount.
 *   Page content swaps instantly via Outlet — no transition animation.
 *   Visual navigation feedback is handled by Navbar's layoutId underline.
 */

import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function RootLayout() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />
      <main>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
