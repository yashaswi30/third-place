import { Link } from "react-router-dom";

const Navbar = () => {
  return (
    <div className="flex justify-between items-center px-10 py-5 bg-[#f5f2ea]">
      <h1 className="text-lg font-semibold text-green-900">Third Places</h1>

      <div className="flex gap-8 text-gray-700">
        <Link className="border-b-2 border-gray-700 pb-1" to="/">Home</Link>
        <Link to="/places">Places</Link>
        <Link to="/events">Events</Link>
        <Link to="/planner">AI Planner</Link>
      </div>
    </div>
  );
};

export default Navbar;