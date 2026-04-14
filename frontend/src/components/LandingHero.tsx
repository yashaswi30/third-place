import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import HeroBg from "../assets/hero-bg.png";

const LandingHero = () => {
  const [scrollY, setScrollY] = useState(0);
  const [locationQuery, setLocationQuery] = useState("");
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
    1
  );

  const heroOpacity = 1 - progress * 0.5;
  const heroScale = 1 - progress * 0.05;
  const heroTranslate = progress * 40;

  const goToPlaces = (query: string) => {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) {
      return;
    }
    navigate(`/places?query=${encodeURIComponent(normalizedQuery)}`);
  };

  const handleSearch = () => {
    goToPlaces(locationQuery);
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
          className="absolute inset-0 w-full h-full object-cover"
          alt=""
        />

        <div className="absolute inset-0 bg-[#0b3d2e]/70" />

        

        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_35%,rgba(16,185,129,0.10),transparent_35%),radial-gradient(circle_at_70%_60%,rgba(234,179,8,0.08),transparent_30%)]" />

        <div className="relative z-10 flex h-[85vh] items-center px-6 md:px-12 lg:px-16">
          <div className="max-w-3xl">
            <h1 className="text-5xl font-bold leading-[0.95] tracking-tight md:text-7xl pt-20">
              Your suburb
              <br />
              already has <span className="text-[#f6b332]">free</span>
              <br />
              <span className="text-[#f6b332]">places</span> to
              <br />
              connect.
            </h1>

            <p className="mt-6 max-w-2xl text-lg text-white/75 md:text-xl">
              You just haven’t found them yet. Discover free parks, libraries,
              community spaces and hidden gems near you — no login, no cost, no
              awkwardness.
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
            <div className="mt-4 flex items-center gap-3 text-sm">
  
  <span className="text-white/60 tracking-widest text-xs">
    POPULAR:
  </span>

  {["Richmond", "Fitzroy", "South Yarra"].map((place) => (
    <button
      key={place}
      onClick={() => goToPlaces(place)}
      className="px-4 py-1 rounded-full border border-white/30 text-white/80 hover:bg-white/20 hover:text-white transition backdrop-blur-sm"
    >
      {place}
    </button>
  ))}

</div>
          </div>
        </div>

        <div className="absolute bottom-24 left-1/2 z-10 -translate-x-1/2 text-center text-xs tracking-[0.2em] text-white/45">
          <p>SCROLL TO EXPLORE</p>
          <div className="mt-2 text-lg">⌄</div>
        </div>
      </div>
    </section>
  );
};

export default LandingHero;