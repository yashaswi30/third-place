import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 120); // adjust trigger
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
        
        <h1
          className={`text-lg font-semibold transition-colors duration-500 ${
            scrolled ? "text-green-900" : "text-white"
          }`}
        >
          Third Places
        </h1>

        <div
          className={`flex gap-8 transition-colors duration-500 ${
            scrolled ? "text-gray-700" : "text-white"
          }`}
        >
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
      </div>
    </div>
  );
};

export default Navbar;