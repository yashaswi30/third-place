/**
 * Footer — Site-wide footer with navigation links.
 */

import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <div className="flex justify-between items-center px-10 py-6 mt-20 bg-[#f5f2ea] text-gray-600">
      <Link to="/" className="font-semibold hover:text-gray-800 transition">
        Third Places
      </Link>

      <div className="flex gap-6 text-sm">
        <a href="#about" className="hover:text-gray-800 transition">
          About Us
        </a>
        <a href="#guidelines" className="hover:text-gray-800 transition">
          Guidelines
        </a>
        <a href="#add" className="hover:text-gray-800 transition">
          Add a Place
        </a>
        <a href="#privacy" className="hover:text-gray-800 transition">
          Privacy
        </a>
      </div>
    </div>
  );
};

export default Footer;