/**
 * PlaceCarousel — Homepage carousel of popular third places.
 *
 * Data: TanStack Query → GET /api/popular-places
 * Carousel engine: Embla Carousel (headless, plugin-based)
 * Loading state: react-loading-skeleton
 *
 * Visual design is preserved exactly from the original.
 */

import { useCallback } from "react";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import { useQuery } from "@tanstack/react-query";
import Skeleton from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";

import { popularPlacesOptions } from "@/queries/places";

// Fallback images for places without a photo reference
import stateLibrary from "@/assets/state-library-victoria.jpg";
import cityLibrary from "@/assets/citty-library.jpg";
import boyd from "@/assets/boyd.jpg";
import birrarungRiver from "@/assets/birrarung-river.jpg";
import fedSquare from "@/assets/federation-square.jpg";

const FALLBACK_IMAGES: Record<string, string> = {
  "State Library Victoria": stateLibrary,
  "City Library": cityLibrary,
  "Boyd Community Hub": boyd,
  "Birrarung Marr": birrarungRiver,
  "Federation Square": fedSquare,
};

function getPlaceImage(name: string | null): string {
  if (!name) return fedSquare;
  return FALLBACK_IMAGES[name] ?? fedSquare;
}

function PlaceCarouselSkeleton() {
  return (
    <div className="flex gap-6 pb-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="shrink-0 w-[320px] md:w-[380px] h-[230px] rounded-3xl overflow-hidden"
        >
          <Skeleton
            height="100%"
            width="100%"
            borderRadius={24}
            baseColor="#e8e5dd"
            highlightColor="#f0ede5"
          />
        </div>
      ))}
    </div>
  );
}

export default function PlaceCarousel() {
  const { data: places, isPending } = useQuery(popularPlacesOptions(6));

  const [emblaRef, emblaApi] = useEmblaCarousel(
    { loop: true, align: "start", dragFree: true },
    [Autoplay({ delay: 4000, stopOnInteraction: true })],
  );

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  return (
    <section className="px-6 md:px-10 mt-10">
      <div className="flex items-center justify-between mb-4">
        <h2 className="mb-3 text-xs uppercase tracking-[0.3em] text-[#c57b4f]">
          POPULAR THIRD PLACES IN MELBOURNE CBD
        </h2>

        <div className="flex gap-2">
          <button
            onClick={scrollPrev}
            className="h-10 w-10 rounded-full border border-[#d9d4c7] bg-white text-[#47644d] shadow-sm"
            aria-label="Scroll left"
          >
            ←
          </button>
          <button
            onClick={scrollNext}
            className="h-10 w-10 rounded-full border border-[#d9d4c7] bg-white text-[#47644d] shadow-sm"
            aria-label="Scroll right"
          >
            →
          </button>
        </div>
      </div>

      {isPending ? (
        <PlaceCarouselSkeleton />
      ) : (
        <div className="overflow-hidden" ref={emblaRef}>
          <div className="flex gap-6 pb-3">
            {(places ?? []).map((place) => (
              <article
                key={place.place_id}
                className="snap-start shrink-0 w-[320px] md:w-[380px] h-[230px] rounded-3xl overflow-hidden relative"
              >
                <img
                  src={getPlaceImage(place.place_name)}
                  alt={place.place_name ?? "Place"}
                  className="absolute inset-0 h-full w-full object-cover"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-black/25" />
                <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                  <h3 className="text-2xl font-semibold">
                    {place.place_name}
                  </h3>
                  <p className="text-sm text-white/90">
                    {place.category_name
                      ? `${place.theme_name} · ${place.category_name}`
                      : place.locality_name}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}