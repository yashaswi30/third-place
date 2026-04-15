/**
 * Navbar — Fixed navigation bar with scroll-aware styling.
 *
 * - Active link has a Motion-animated underline indicator
 * - Scroll-aware background (transparent → frosted glass)
 * - Dead links (Events, AI Planner) disabled with Coming Soon tooltip
 */

import { Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
<<<<<<< HEAD
import { NavLink } from "react-router-dom";
=======
import { motion } from "motion/react";

/** Route order used to determine slide direction for page transitions. */
const NAV_ITEMS = [
  { path: "/", label: "Home" },
  { path: "/places", label: "Places" },
] as const;

const DISABLED_ITEMS = [
  { label: "Events" },
  { label: "AI Planner" },
] as const;

>>>>>>> d462286d190a053975dcf52a1093a75932806dc0
const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 120);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const underlineColor = scrolled ? "#1b4332" : "#ffffff";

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

        <nav
          className={`flex gap-8 transition-colors duration-500 ${
            scrolled ? "text-gray-700" : "text-white"
          }`}
        >
<<<<<<< HEAD
          <NavLink
    to="/"
    className={({ isActive }) =>
      `pb-1 ${
        isActive
          ? scrolled
            ? "border-b-2 border-gray-700"
            : "border-b-2 border-white"
          : "border-b-2 border-transparent"
      }`
    }
  >
    Home
  </NavLink>

  <NavLink
    to="/places"
    className={({ isActive }) =>
      `pb-1 ${
        isActive
          ? scrolled
            ? "border-b-2 border-gray-700"
            : "border-b-2 border-white"
          : "border-b-2 border-transparent"
      }`
    }
  >
    Places
  </NavLink>

  <NavLink
    to="/events"
    className={({ isActive }) =>
      `pb-1 ${
        isActive
          ? scrolled
            ? "border-b-2 border-gray-700"
            : "border-b-2 border-white"
          : "border-b-2 border-transparent"
      }`
    }
  >
    Events
  </NavLink>

  <NavLink
    to="/planner"
    className={({ isActive }) =>
      `pb-1 ${
        isActive
          ? scrolled
            ? "border-b-2 border-gray-700"
            : "border-b-2 border-white"
          : "border-b-2 border-transparent"
      }`
    }
  >
    AI Planner
  </NavLink>
        </div>
=======
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className="relative pb-1"
              >
                {item.label}
                {isActive && (
                  <motion.div
                    layoutId="nav-underline"
                    className="absolute bottom-0 left-0 right-0 h-[2px]"
                    style={{ backgroundColor: underlineColor }}
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  />
                )}
              </Link>
            );
          })}

          {DISABLED_ITEMS.map((item) => (
            <span
              key={item.label}
              className="opacity-50 cursor-not-allowed"
              title="Coming Soon"
            >
              {item.label}
            </span>
          ))}
        </nav>
>>>>>>> d462286d190a053975dcf52a1093a75932806dc0
      </div>
    </div>
  );
};

export default Navbar;