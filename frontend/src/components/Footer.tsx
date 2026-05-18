/**
 * Footer — Site-wide footer with navigation links.
 */

import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <div className="flex justify-between items-center px-10 py-6 scroll-pt-1.5 bg-[#f5f2ea] text-gray-600">
      <Link to="/" className="font-semibold hover:text-gray-800 transition">
        My Third Place
      </Link>
      <p>© 2026 My Third Place. All rights reserved.</p>
    </div>
  );
};

export default Footer;