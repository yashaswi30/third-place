import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 120);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <>
      {/* NAVBAR */}
      <div
        className={`fixed top-0 left-0 w-full z-[1200] transition-all duration-500 ${
          scrolled
            ? "bg-[#f5f2ea]/90 backdrop-blur-md shadow-md"
            : "bg-[#003A25]"
        }`}
      >
        <div className="flex justify-between items-center px-6 md:px-10 py-5">
          {/* LOGO */}
          <NavLink to="/">
            <div className="flex items-center">
              <img src="/Logo.png" alt="Logo" className="h-8" />
              <h1
                className={`text-lg font-semibold px-3 transition-colors duration-500 ${
                  scrolled ? "text-green-900" : "text-white"
                }`}
              >
                My Third Place
              </h1>
            </div>
          </NavLink>

          {/* DESKTOP NAV */}
          <div
            className={`hidden md:flex gap-8 transition-colors duration-500 ${
              scrolled ? "text-gray-700" : "text-white"
            }`}
          >
            {/* <NavLink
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
            </NavLink> */}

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
  to="/ai-planner"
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

          {/* HAMBURGER (MOBILE) */}
          <button
            onClick={() => setMenuOpen(true)}
            className={`md:hidden text-2xl ${
              scrolled ? "text-black" : "text-white"
            }`}
          >
            ☰
          </button>
        </div>
      </div>

      {/* MOBILE SIDEBAR */}
      <div
        className={`fixed top-0 right-0 h-full w-[260px] bg-white z-[1300] transform transition-transform duration-300 ${
          menuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Close button */}
        <div className="flex justify-end p-4">
          <button onClick={() => setMenuOpen(false)} className="text-2xl">
            ✕
          </button>
        </div>

        {/* Links */}
        <div className="flex flex-col gap-6 px-6 text-lg text-[#0f3b2f]">
          <NavLink to="/places" onClick={() => setMenuOpen(false)}>
            Places
          </NavLink>
          <NavLink to="/events" onClick={() => setMenuOpen(false)}>
            Events
          </NavLink>
          <div className="cursor-not-allowed select-none text-[#0f3b2f]/40">
            AI Planner
          </div>
        </div>
      </div>

      {/* OVERLAY */}
      {menuOpen && (
        <div
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 bg-black/40 z-[1200]"
        />
      )}
    </>
  );
};

export default Navbar;
