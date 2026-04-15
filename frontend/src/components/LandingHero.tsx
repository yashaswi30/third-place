import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import HeroBg from "../assets/hero-bg.png";

const LandingHero = () => {
  const [scrollY, setScrollY] = useState(0);
  const [locationQuery, setLocationQuery] = useState("");
  const [suburbStats, setSuburbStats] = useState<SuburbStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState("");

  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const fadeStart = 0;
  const fadeEnd = 700;

  const progress = Math.min(
    Math.max((scrollY - fadeStart) / (fadeEnd - fadeStart), 0),
    1,
  );

  const heroOpacity = 1 - progress * 0.5;
  const heroScale = 1 - progress * 0.05;
  const heroTranslate = progress * 40;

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

  const amenityConfig = [
    { key: "cafes", label: "Cafés", icon: "☕" },
    { key: "parks", label: "Parks", icon: "🌳" },
    { key: "libraries", label: "Libraries", icon: "📚" },
    { key: "seats", label: "Seats", icon: "🪑" },
    { key: "fountains", label: "Fountains", icon: "⛲" },
    { key: "toilets", label: "Toilets", icon: "🚻" },
  ] as const;

  const fetchSuburbStats = async (query: string) => {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return;

    try {
      setLoadingStats(true);
      setStatsError("");
      setSuburbStats(null);

      const response = await fetch(
        `http://127.0.0.1:8000/api/suburb-stats?query=${encodeURIComponent(
          normalizedQuery,
        )}`,
      );

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || "Suburb not found");
      }

      setSuburbStats(data);
    } catch (error) {
      setStatsError("No suburb data found for that search.");
      setSuburbStats(null);
    } finally {
      setLoadingStats(false);
    }
  };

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
    <section className="relative h-[120vh] bg-[#f5f2ea]">
      <div
        className="sticky top-0 h-screen overflow-hidden text-white"
        style={{
          opacity: heroOpacity,
          transform: `translateY(${heroTranslate}px) scale(${heroScale})`,
          transformOrigin: "center top",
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
          <div className="grid w-full grid-cols-1 gap-10 lg:grid-cols-2 lg:items-center">
            {/* LEFT SIDE */}
            <div className="max-w-3xl px-10">
              <h1 className="pt-20 text-5xl font-bold leading-[0.95] tracking-tight md:text-7xl">
                Your suburb
                <br />
                already has <span className="text-[#f6b332]">Third</span>
                <br />
                <span className="text-[#f6b332]">Places</span> to
                <br />
                connect.
              </h1>

              <p className="mt-6 max-w-2xl text-lg text-white/75 md:text-xl">
                You just haven’t found them yet. Discover free parks, libraries,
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
                  onClick={handleSearch}
                  className="rounded-xl bg-[#0c5c45] px-6 py-3 font-medium text-white"
                >
                  Search
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-xs tracking-widest text-white/60">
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

              {statsError && (
                <p className="mt-6 text-sm text-[#f6b332]">{statsError}</p>
              )}
            </div>

            {/* RIGHT SIDE */}
            <div className="flex justify-center lg:justify-end px-10 ">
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
                    {amenityConfig.map((item) => (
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
            </div>
          </div>
        </div>

        {/* EXPLORE / SCROLL CUE */}
        <div className="absolute bottom-10 left-1/2 z-10 -translate-x-1/2 text-center animate-bounce">
          <p className="text-[11px] tracking-[0.25em] text-white/45">
            SCROLL TO EXPLORE
          </p>
          <div className="mt-2 text-lg text-white/45">⌄</div>
        </div>
      </div>
    </section>
  );
};

export default LandingHero;
