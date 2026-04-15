import { useSearchParams, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import Navbar from "../components/Navbar";

const RegisterInterest = () => {
  const [searchParams] = useSearchParams();
  const suburbFromQuery = searchParams.get("suburb") || "";
    const navigate = useNavigate();


  const [suburb, setSuburb] = useState(suburbFromQuery);
  const [postcode, setPostcode] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = () => {
    // later: send to backend
    setSubmitted(true);
  };

  return (
    <div>
        <Navbar></Navbar>
  
    <div className="min-h-screen bg-[#f5f2ea] flex items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-md relative">
        <button
                onClick={() => {
  if (window.history.length > 1) {
    navigate(-1);
  } else {
    navigate("/");
  }
}}
                className="absolute right-4 top-4 text-gray-400 transition hover:text-gray-700"
              >
                ✕
              </button>
        
        {!submitted ? (
          <>
          
            <h1 className="text-2xl font-semibold text-[#0b3d2e]">
              Register Interest
            </h1>

            <p className="mt-2 text-sm text-gray-600">
              Help us prioritise new areas by telling us where you want to connect.
            </p>

            <div className="mt-6">
              <label className="text-sm text-gray-700">Suburb</label>
              <input
                value={suburb}
                onChange={(e) => setSuburb(e.target.value)}
                className="mt-1 w-full rounded-lg border px-4 py-2 outline-none"
              />
            </div>

            <div className="mt-4">
              <label className="text-sm text-gray-700">Postcode</label>
              <input
                value={postcode}
                onChange={(e) => setPostcode(e.target.value)}
                placeholder="e.g. 3065"
                className="mt-1 w-full rounded-lg border px-4 py-2 outline-none"
              />
            </div>

            <button
              onClick={handleSubmit}
              className="mt-6 w-full rounded-xl bg-[#0c5c45] px-5 py-3 text-white"
            >
              Submit request
            </button>
          </>
        ) : (
          <div className="text-center">
            <h2 className="text-xl font-semibold text-[#0b3d2e]">
              ✅ Request submitted
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Thanks! We’ve recorded your interest for {suburb}.
            </p>
          </div>
        )}
      </div>
    </div>
      </div>
  );
};

export default RegisterInterest;