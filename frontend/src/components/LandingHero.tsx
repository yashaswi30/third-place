
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useScroll, useTransform } from "framer-motion";
import HeroBg from "../assets/hero-bg.png";

type SuburbStats = {
  suburb_name: string;
  postcode: string;
  amenities: {
    cafes: number;
    parks: number;
    libraries: number;
    seats: number;
    fountains: number;
    toilets: number;
  };
};

const AMENITY_CONFIG = [
  { key: "cafes", label: "Cafés", icon: "☕" },
  { key: "parks", label: "Parks", icon: "🌳" },
  { key: "libraries", label: "Libraries", icon: "📚" },
  { key: "seats", label: "Seats", icon: "🪑" },
  { key: "fountains", label: "Fountains", icon: "⛲" },
  { key: "toilets", label: "Toilets", icon: "🚻" },
] as const;

const LandingHero = () => {
  const [locationQuery, setLocationQuery] = useState("");
  const [suburbStats, setSuburbStats] = useState<SuburbStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState("");
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);

  const navigate = useNavigate();
  const heroRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const heroOpacity = useTransform(scrollYProgress, [0, 1], [1, 0.5]);
  const heroScale = useTransform(scrollYProgress, [0, 1], [1, 0.95]);
  const heroTranslateY = useTransform(scrollYProgress, [0, 1], [0, 40]);

  const fetchSuburbStats = async (query: string) => {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return;

    try {
      setLoadingStats(true);
      setStatsError("");
      setSuburbStats(null);
      setShowUnsupportedModal(false);

      const response = await fetch(
        `${import.meta.env.VITE_API_BASE_URL}/api/suburb-stats?query=${encodeURIComponent(
          normalizedQuery
        )}`
      );

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || "Suburb not found");
      }

      setSuburbStats(data);
    } catch (error) {
      setStatsError("No suburb data found for that search.");
      setSuburbStats(null);
      setShowUnsupportedModal(true);
    } finally {
      setLoadingStats(false);
    }
  };

  const statsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
  if (suburbStats && statsSectionRef.current) {
    statsSectionRef.current.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }
}, [suburbStats]);

  const handleSearch = async () => {
    await fetchSuburbStats(locationQuery);
  };

  const handlePopularClick = async (place: string) => {
    setLocationQuery(place);
    await fetchSuburbStats(place);
  };

  const handleViewPlaces = () => {
    if (!suburbStats) return;
    navigate(`/places?query=${encodeURIComponent(suburbStats.suburb_name)}`);
  };
  return (
    <>
    <section ref={heroRef} className="relative h-[120vh] bg-[#f5f2ea]">
      <motion.div
        className="sticky top-0 h-screen overflow-hidden text-white"
        style={{
          opacity: heroOpacity,
          y: heroTranslateY,
          scale: heroScale,
        }}
      >
        <img
          src={HeroBg}
          className="absolute inset-0 h-full w-full object-cover"
          alt=""
        />

        <div className="absolute inset-0 bg-[#0b3d2e]/70" />

        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_35%,rgba(16,185,129,0.10),transparent_35%),radial-gradient(circle_at_70%_60%,rgba(234,179,8,0.08),transparent_30%)]" />

        <div className="relative z-10 flex min-h-[85vh] items-center px-6 md:px-12 lg:px-16">
          <div className="w-full">
            {/* LEFT — Search */}
            <div className="max-w-3xl px-0 lg:px-10">
              <h1 className="text-5xl font-bold leading-[0.95] tracking-tight md:text-7xl pt-20">
                Your suburb
                <br />
                already has <span className="text-[#f6b332]">third</span>
                <br />
                <span className="text-[#f6b332]">places</span> to
                <br />
                connect.
              </h1>

              <p className="mt-6 max-w-2xl text-lg text-white/75 md:text-xl">
                You just haven't found them yet. Discover free parks, libraries,
                community spaces and hidden gems near you.
              </p>

              <div className="mt-8 flex w-full max-w-xl items-center rounded-2xl bg-white p-2 shadow-xl">
                <div className="flex flex-1 items-center px-3">
                  <span className="mr-3 text-gray-500">⌖</span>
                  <input
                    type="text"
                    placeholder="Enter suburb or postcode (e.g. Fitzroy)"
                    className="w-full bg-transparent text-gray-800 outline-none"
                    value={locationQuery}
                    onChange={(event) => setLocationQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        handleSearch();
                      }
                    }}
                  />
                </div>
                <button
      onClick={() => handleSearch()}

                  className="rounded-xl bg-[#0c5c45] px-6 py-3 font-medium text-white transition hover:bg-[#0a4d3a]"
                >
                  Search
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-white/60 tracking-widest text-xs">
                  POPULAR:
                </span>

                {["Docklands", "Carlton", "South Yarra"].map((place) => (
                  <button
                    key={place}
                    onClick={() => handlePopularClick(place)}
                    className="rounded-full border border-[#f6b332]/30 px-4 py-1 text-white/80 bg-[#f6b332]/20 transition hover:bg-[#f6b332]/40 hover:text-white"
                  >
                    {place}
                  </button>
                ))}
              </div>
              {loadingStats && (
  <p className="mt-6 text-sm text-white/70">
    Loading suburb amenities...
  </p>
)}
{showUnsupportedModal && statsError && (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4">
    <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-[#12382d] p-6 text-white shadow-2xl">
      <button
        onClick={() => setShowUnsupportedModal(false)}
        className="absolute right-4 top-4 text-white/60 hover:text-white"
      >
        ✕
      </button>

      <h3 className="text-2xl font-semibold text-white">
        We’re still mapping this area 👀
      </h3>

      <p className="mt-2 text-sm text-white/70">
        We couldn’t find data for{" "}
        <span className="font-semibold text-white">{locationQuery}</span> yet,
        but you can still explore nearby areas.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {["West Melbourne", "Melbourne", "St Kilda Road"].map((place) => (
          <button
            key={place}
            onClick={() => {
              setShowUnsupportedModal(false);
              handlePopularClick(place);
            }}
            className="rounded-full border border-white/30 px-4 py-1 text-white/80 backdrop-blur-sm transition hover:bg-white/20 hover:text-white"
          >
            {place}
          </button>
        ))}
      </div>

      <button
        onClick={() => {
          setShowUnsupportedModal(false);
          navigate(
            `/register-interest?suburb=${encodeURIComponent(locationQuery)}`
          );
        }}
        className="mt-6 rounded-xl bg-[#f6b332] px-5 py-3 font-medium text-[#0b3d2e] transition hover:bg-[#ffd166]"
      >
        Register interest in this area
      </button>
    </div>
  </div>
)}

      </div>

          {/* <div className="flex justify-center lg:justify-end px-10 ">
            {suburbStats ? (
              <div className="mb-5 w-full max-w-xl rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-xs mt-20">
                <div className="mb-5 w-full max-w-xl rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-xs">
                  <h3 className="text-2xl font-semibold text-white">
                    What’s in {suburbStats.suburb_name}
                  </h3>
                  <p className="text-sm text-white/70">
                    A quick local snapshot of third-place amenities
                  </p>
                </div>

                  <div className="grid grid-cols-3 gap-4 ">
                    {AMENITY_CONFIG.map((item) => (
                      <div
                        key={item.key}
                        className=" text-center w-full max-w-xl rounded-3xl border p-4 border-white/15 bg-white/20 backdrop-blur-xs"
                      >
                        <div className="mb-2 text-2xl">{item.icon}</div>
                        <p className="text-sm text-white/75">{item.label}</p>
                        <p className="mt-1 text-2xl font-bold text-white">
                          {suburbStats.amenities[item.key]}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={handleViewPlaces}
                      className="mt-6 rounded-xl bg-[#f6b332] px-5 py-3 font-bold text-[#0b3d2e] transition hover:bg-[#ffd166]"
                    >
                      View places in {suburbStats.suburb_name} ›
                    </button>
                  </div>
                </div>
              ) : (
                <div />
              )}
            </div> */}
          </div>
        </div>

      <div className="absolute bottom-10 left-1/2 z-10 -translate-x-1/2 text-center animate-bounce">
        <p className="text-[11px] tracking-[0.25em] text-white/45">
          SCROLL TO EXPLORE
        </p>
        <div className="mt-2 text-lg text-white/45">⌄</div>
      </div>
    </motion.div>

  </section>
{suburbStats && (
  <section
    ref={statsSectionRef}
    className="scroll-mt-24 bg-[#eceae5] px-10 py-10 md:px-12 lg:px-16"
  >
    <div className="mx-auto max-w-7xl">

   {/* Heading + CTA */}
<div className="mb-6 flex items-center justify-between">
  
  <div>
    <p className="text-xs uppercase tracking-[0.3em] text-[#c57b4f]">
      Local Snapshot
    </p>

    <h2 className="mt-2 text-3xl font-bold text-[#0f3b2f]">
      What’s in {suburbStats.suburb_name}
    </h2>
  </div>

  <button
    onClick={handleViewPlaces}
    className="rounded-xl bg-[#f6b332] px-5 py-2.5 font-semibold text-[#0b3d2e] hover:bg-[#ffd166]"
  >
    View places in {suburbStats.suburb_name} ›
  </button>


        
        
      </div>

      {/* Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {AMENITY_CONFIG.map((item, index) => {
          const iconBg = [
            "bg-[#cfeee2]",
            "bg-[#f4dfcf]",
            "bg-[#ece8df]",
            "bg-[#ece8df]",
            "bg-[#e4edf5]",
            "bg-[#ece8df]",
          ];

          const subtitleMap: Record<string, string> = {
            cafes: "Active establishments",
            parks: "Local parks & reserves",
            libraries: "Public libraries",
            seats: "Public seating",
            fountains: "Water access points",
            toilets: "Public facilities",
          };

          return (
            <div
              key={item.key}
              className="rounded-2xl bg-[#f8f8f8] p-5 shadow-sm"
            >
              {/* Top row */}
              <div className="flex items-center justify-between mb-6">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg ${iconBg[index]}`}
                >
                  {item.icon}
                </div>

                <span className="text-[10px] tracking-[0.25em] text-[#6b7b73] uppercase">
                  {item.label}
                </span>
              </div>

              {/* Number */}
              <p className="text-3xl font-bold text-[#0f3b2f] leading-none">
                {suburbStats.amenities[item.key]}
              </p>

              {/* Subtitle */}
              <p className="mt-2 text-sm text-[#6b7b73]">
                {subtitleMap[item.key]}
              </p>
            </div>
          );
        })}
      </div>

   

    </div>
  </section>
)}
 </>
);
};

export default LandingHero;
