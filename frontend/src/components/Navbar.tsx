/**
 * Navbar — Fixed navigation bar with scroll-aware style transition.
 *
 * Uses Motion for smooth scroll-linked opacity transitions.
 * Dead links (Events, AI Planner) are disabled with "Coming Soon" tooltip.
 */

import { Link } from "react-router-dom";
import { useEffect, useState } from "react";

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 120);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div
      className={`fixed top-0 left-0 w-full z-[1200] transition-all duration-500 ${
        scrolled
          ? "bg-[#f5f2ea]/90 backdrop-blur-md shadow-md"
          : "bg-[#003A25]"
      }`}
    >
      <div className="flex justify-between items-center px-10 py-5">
        <Link to="/">
          <h1
            className={`text-lg font-semibold transition-colors duration-500 ${
              scrolled ? "text-green-900" : "text-white"
            }`}
          >
            Third Places
          </h1>
        </Link>

        <div
          className={`flex gap-8 transition-colors duration-500 ${
            scrolled ? "text-gray-700" : "text-white"
          }`}
        >
          <Link
            className={`pb-1 ${
              scrolled
                ? "border-b-2 border-gray-700"
                : "border-b-2 border-white"
            }`}
            to="/"
          >
            Home
          </Link>

          <Link to="/places">Places</Link>

          <span
            className="opacity-50 cursor-not-allowed"
            title="Coming Soon"
          >
            Events
          </span>

          <span
            className="opacity-50 cursor-not-allowed"
            title="Coming Soon"
          >
            AI Planner
          </span>
        </div>
      </div>
    </div>
  );
};

export default Navbar;