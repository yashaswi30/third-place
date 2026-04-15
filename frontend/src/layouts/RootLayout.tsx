/**
 * RootLayout — Persistent shell for all pages.
 *
 * Architecture:
 *   Navbar and Footer render ONCE here and never unmount.
 *   Page content swaps instantly via Outlet — no transition animation.
 *   Visual navigation feedback is handled by Navbar's layoutId underline.
 */

import { Outlet } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function RootLayout() {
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
