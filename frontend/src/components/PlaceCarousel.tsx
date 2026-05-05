import { useNavigate } from "react-router-dom";

import stateLibrary from "@/assets/state-library-victoria.jpg";
import cityLibrary from "@/assets/citty-library.jpg";
import dfoSouthWharf from "@/assets/dfo.webp";
import birrarungRiver from "@/assets/birrarung-river.jpg";
import alexandraGardens from "@/assets/alexandra.jpg";

type Place = {
  name: string;
  subtitle: string;
  image: string;
};

const places: Place[] = [
  {
    name: "State Library Victoria",
    subtitle: "Best for: Reading, studying, quiet breaks",
    image: stateLibrary,
  },
  {
    name: "City Library",
    subtitle: "Best for: Free workspace, Wi-Fi, casual study",
    image: cityLibrary,
  },
  {
      name: "DFO South Wharf",
  subtitle: "Best for: Shopping, food breaks, casual wandering",
  image: dfoSouthWharf,
  },
  {
    name: "Birrarung Marr",
    subtitle: "Best for: Walks, fresh air, solo-but-not-alone time",
    image: birrarungRiver,
  },
  {
    name: "Alexandra Gardens",
  subtitle: "Best for: Riverside walks, picnics, quiet outdoor breaks",
  image: alexandraGardens,
  },
];

export default function PlaceCarousel() {
  const navigate = useNavigate();
  const scrollByAmount = 380;

  const scrollLeft = () => {
    const el = document.getElementById("places-carousel");
    el?.scrollBy({ left: -scrollByAmount, behavior: "smooth" });
  };

  const scrollRight = () => {
    const el = document.getElementById("places-carousel");
    el?.scrollBy({ left: scrollByAmount, behavior: "smooth" });
  };

  const goToPlaceSearch = (placeName: string) => {
    navigate(`/places?query=${encodeURIComponent(placeName)}`);
  };

  return (
    <section className="px-6 md:px-10 mt-10">
      <div className="flex items-center justify-between">
        <h2 className="max-w text-5xl font-bold leading-[0.95] text-[#0f3b2f] md:text-5xl">
          Where are people going?
        </h2>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={scrollLeft}
            className="h-10 w-10 rounded-full border border-[#d9d4c7] bg-white text-[#47644d] shadow-sm"
            aria-label="Scroll left"
          >
            ←
          </button>

          <button
            type="button"
            onClick={scrollRight}
            className="h-10 w-10 rounded-full border border-[#d9d4c7] bg-white text-[#47644d] shadow-sm"
            aria-label="Scroll right"
          >
            →
          </button>
        </div>
      </div>

      <div className="pb-10">
        <h2 className="text-xs uppercase font-bold tracking-[0.3em] text-[#c57b4f] mt-5">
          POPULAR THIRD PLACES IN MELBOURNE CBD
        </h2>
      </div>

      <div
        id="places-carousel"
        className="flex gap-6 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-3 no-scrollbar"
      >
        {places.map((place) => (
          <button
            key={place.name}
            type="button"
            onClick={() => goToPlaceSearch(place.name)}
            className="group snap-start shrink-0 w-[320px] md:w-[380px] h-[230px] rounded-3xl overflow-hidden relative text-left cursor-pointer focus:outline-none focus:ring-4 focus:ring-[#c57b4f]/40"
            aria-label={`Search for ${place.name}`}
          >
            <img
              src={place.image}
              alt={place.name}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />

            <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition" />

            <div className="absolute inset-0 flex flex-col justify-end p-4 text-white">
              <h3 className="text-2xl font-semibold translate-y-2 transition-all duration-300 group-hover:translate-y-0">
                {place.name}
              </h3>

              <p className="text-sm text-white/90 opacity-0 translate-y-2 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0">
                {place.subtitle}
              </p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}