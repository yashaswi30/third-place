import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useScroll, useTransform } from "framer-motion";
import HeroBg from "../assets/hero-bg.png";
import { api } from "@/lib/api";
import type { SuburbStatsResponse } from "@/types/api";

const AMENITY_CONFIG = [
  { key: "cafes", label: "Cafés", icon: "☕" },
  { key: "parks", label: "Parks", icon: "🌳" },
  { key: "libraries", label: "Libraries", icon: "📚" },
  { key: "seats", label: "Seats", icon: "🪑" },
  { key: "fountains", label: "Fountains", icon: "⛲" },
  { key: "toilets", label: "Toilets", icon: "🚻" },
] as const;

const MELBOURNE_QUERY_REGEX = /^melbourne(?:\s+cbd)?$/i;
const MELBOURNE_POSTCODE = "3000";

type LocalitySuggestion = {
  locality_id: number;
  locality_name: string;
  postcode: string | null;
  label: string;
  value: string;
  place_count: number;
  covered: boolean;
  match_type: "postcode" | "locality";
};

const API_BASE_URL =
  import.meta.env.VITE_API_URL ??
  "https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com";

const isPostcodeLike = (value: string) => /^\d+$/.test(value.trim());

const LandingHero = () => {
  const [locationQuery, setLocationQuery] = useState("");
  const [suburbStats, setSuburbStats] = useState<SuburbStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState("");
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);

  const [suggestions, setSuggestions] = useState<LocalitySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const navigate = useNavigate();
  const heroRef = useRef<HTMLElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const statsSectionRef = useRef<HTMLDivElement>(null);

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

    const canonicalQuery = MELBOURNE_QUERY_REGEX.test(normalizedQuery)
      ? MELBOURNE_POSTCODE
      : normalizedQuery;

    try {
      setLoadingStats(true);
      setStatsError("");
      setSuburbStats(null);
      setShowUnsupportedModal(false);

      const data = await api.suburbStats(canonicalQuery);
      setSuburbStats(data);
    } catch {
      setStatsError("No suburb data found for that search.");
      setSuburbStats(null);
      setShowUnsupportedModal(true);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    if (suburbStats && statsSectionRef.current) {
      statsSectionRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [suburbStats]);

  const suppressNextSuggestionOpen = useRef(false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
        setHighlightedIndex(-1);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const query = locationQuery.trim();

    const shouldSearch =
      (isPostcodeLike(query) && query.length >= 1) ||
      (!isPostcodeLike(query) && query.length >= 2);

    if (!shouldSearch) {
      setSuggestions([]);
      setShowSuggestions(false);
      setHighlightedIndex(-1);
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsLoadingSuggestions(true);

      try {
        const response = await fetch(
          `${API_BASE_URL}/api/localities/suggestions?q=${encodeURIComponent(query)}&limit=8`,
        );

        if (!response.ok) {
          throw new Error("Failed to load suggestions");
        }

        const data: LocalitySuggestion[] = await response.json();
setSuggestions(data);

if (suppressNextSuggestionOpen.current) {
  suppressNextSuggestionOpen.current = false;
  setShowSuggestions(false);
} else {
  setShowSuggestions(true);
}

setHighlightedIndex(-1);
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        setIsLoadingSuggestions(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [locationQuery]);

  const handleSearch = async (overrideValue?: string) => {
    const finalQuery = (overrideValue ?? locationQuery).trim();
    if (!finalQuery) return;

    setShowSuggestions(false);
    setHighlightedIndex(-1);
    await fetchSuburbStats(finalQuery);
  };

  const handlePopularClick = async (place: string) => {
    setLocationQuery(place);
    setShowSuggestions(false);
    setHighlightedIndex(-1);
    await fetchSuburbStats(place);
  };

  const handleViewPlaces = () => {
    if (!suburbStats) return;
    navigate(`/places?query=${encodeURIComponent(suburbStats.suburb_name)}`);
  };

 const handleSelectSuggestion = async (item: LocalitySuggestion) => {
  suppressNextSuggestionOpen.current = true;
  setLocationQuery(item.value);
  setShowSuggestions(false);
  setHighlightedIndex(-1);
  await handleSearch(item.value);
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

          <div className="relative z-6 flex min-h-[85vh] items-center px-3 md:px-12 lg:px-16">
            <div className="mx-auto w-full max-w-7xl">
              <div className="max-w-3xl pt-20 md:pt-24 lg:pt-28">
                <h1 className="pt-10 text-5xl font-bold leading-[0.95] tracking-tight md:text-7xl">
                  Your
                  <span className="text-[#f6b332]"> Third</span>
                  <span className="text-[#f6b332]"> Places</span>
                  <br />
                  are closer <br />
                  than you think.
                </h1>

                <p className="mt-6 max-w-2xl text-lg text-white/75 md:text-xl">
                  Beyond home. Beyond work. Your city has more to offer. Discover
                  the parks, cafés, libraries and community spaces where Melbourne
                  comes alive.
                </p>

                <div ref={wrapperRef} className="relative mt-8 w-full max-w-xl">
                  <div className="flex items-center rounded-2xl bg-white p-2 shadow-xl">
                    <div className="flex flex-1 items-center px-3">
                      <span className="mr-3 text-gray-500">⌖</span>
                      <input
                        type="text"
                        placeholder="Enter Locality or postcode in Melbourne city (e.g. Fitzroy)"
                        className="w-full bg-transparent text-gray-800 outline-none"
                        value={locationQuery}
                        onChange={(e) => {
                          setLocationQuery(e.target.value);
                          setShowSuggestions(true);
                        }}
                        onFocus={() => {
                          if (suggestions.length > 0) setShowSuggestions(true);
                        }}
                        onKeyDown={(e) => {
                          if (!showSuggestions || suggestions.length === 0) {
                            if (e.key === "Enter") {
                              handleSearch();
                            }
                            return;
                          }

                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setHighlightedIndex((prev) =>
                              prev < suggestions.length - 1 ? prev + 1 : 0,
                            );
                          }

                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setHighlightedIndex((prev) =>
                              prev > 0 ? prev - 1 : suggestions.length - 1,
                            );
                          }

                          if (e.key === "Enter") {
                            e.preventDefault();

                            if (highlightedIndex >= 0) {
                              void handleSelectSuggestion(
                                suggestions[highlightedIndex],
                              );
                            } else {
                              void handleSearch();
                            }
                          }

                          if (e.key === "Escape") {
                            setShowSuggestions(false);
                            setHighlightedIndex(-1);
                          }
                        }}
                      />
                    </div>

                    <button
                      onClick={() => {
                        void handleSearch();
                      }}
                      className="rounded-xl bg-[#0c5c45] px-6 py-3 font-medium text-white transition hover:bg-[#0a4d3a]"
                    >
                      Search
                    </button>
                  </div>

                  {showSuggestions &&
                    (suggestions.length > 0 || isLoadingSuggestions) && (
                      <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-xl">
                        {isLoadingSuggestions ? (
                          <div className="px-4 py-3 text-sm text-gray-500">
                            Loading...
                          </div>
                        ) : (
                          <ul className="max-h-40 overflow-y-auto py-2">
                            {suggestions.map((item, index) => (
                              <li
                                key={`${item.locality_id}-${item.match_type}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleSelectSuggestion(item);
                                  }}
                                  className={`flex w-full items-start justify-between px-4 py-3 text-left transition ${
                                    highlightedIndex === index
                                      ? "bg-[#f7faf8]"
                                      : "hover:bg-[#f7faf8]"
                                  }`}
                                >
                                  <div>
                                    <p className="font-medium text-[#163b2d]">
                                      {item.label}
                                    </p>
                                    <p className="text-sm text-gray-500">
                                      {item.place_count} places
                                    </p>
                                  </div>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-xs tracking-widest text-white/60">
                    POPULAR:
                  </span>

                  {["Docklands", "Carlton", "South Yarra"].map((place) => (
                    <button
                      key={place}
                      onClick={() => {
                        void handlePopularClick(place);
                      }}
                      className="rounded-full border border-[#f6b332]/60 bg-[#f6b332]/50 px-4 py-1 text-white/80 transition hover:bg-[#f6b332]/80 hover:text-white"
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
                        We're still mapping this area 👀
                      </h3>

                      <p className="mt-2 text-sm text-white/70">
                        We couldn't find data for{" "}
                        <span className="font-semibold text-white">
                          {locationQuery}
                        </span>{" "}
                        yet, but you can still explore nearby areas.
                      </p>

                      <div className="mt-4 flex flex-wrap gap-2">
                        {["West Melbourne", "Melbourne", "St Kilda Road"].map(
                          (place) => (
                            <button
                              key={place}
                              onClick={() => {
                                setShowUnsupportedModal(false);
                                void handlePopularClick(place);
                              }}
                              className="rounded-full border border-white/30 px-4 py-1 text-white/80 backdrop-blur-sm transition hover:bg-white/20 hover:text-white"
                            >
                              {place}
                            </button>
                          ),
                        )}
                      </div>

                      <div className="flex justify-end">
                        <button
                          onClick={() => {
                            setShowUnsupportedModal(false);
                            navigate(
                              `/register-interest?suburb=${encodeURIComponent(locationQuery)}`,
                            );
                          }}
                          className="mt-6 rounded-xl bg-[#f6b332] px-5 py-3 font-medium text-[#0b3d2e] transition hover:bg-[#ffd166]"
                        >
                          Register interest in this area
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="absolute bottom-10 left-1/2 z-10 -translate-x-1/2 animate-bounce text-center">
            <p className="text-[11px] tracking-[0.25em] text-white/80">
              SCROLL TO EXPLORE
            </p>
            <div className="mt-2 text-lg text-white/80">⌄</div>
          </div>
        </motion.div>
      </section>

      {suburbStats && (
        <section
          ref={statsSectionRef}
          className="scroll-mt-24 bg-[#eceae5] px-10 py-10 md:px-12 lg:px-16"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#c57b4f]">
                  Local Snapshot
                </p>
                <h2 className="mt-2 text-3xl font-bold text-[#0f3b2f]">
                  What's in {suburbStats.suburb_name}
                </h2>
              </div>

              <button
                onClick={handleViewPlaces}
                className="rounded-xl bg-[#f6b332] px-5 py-2.5 font-semibold text-[#0b3d2e] hover:bg-[#ffd166]"
              >
                View places in {suburbStats.suburb_name} ›
              </button>
            </div>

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
                    <div className="mb-6 flex items-center justify-between">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg ${iconBg[index]}`}
                      >
                        {item.icon}
                      </div>

                      <span className="text-[10px] uppercase tracking-[0.25em] text-[#6b7b73]">
                        {item.label}
                      </span>
                    </div>

                    <p className="text-3xl font-bold leading-none text-[#0f3b2f]">
                      {suburbStats.amenities[item.key]}
                    </p>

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