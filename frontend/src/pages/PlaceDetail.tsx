import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { placeDetailOptions } from "@/queries/places";
import Navbar from "@/components/Navbar";

type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

const dayLabels: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const weekdayLabels: Record<DayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const moodEmojiMap: Record<string, string> = {
  cosy: "🧸",
  creative: "🎨",
  lively: "⚡",
  outdoorsy: "🌿",
  quiet: "🤫",
  relaxed: "😌",
  social: "🫶",
  studious: "📚",
};

const getMoodEmoji = (tagName: string) =>
  moodEmojiMap[tagName.toLowerCase()] ?? "🙂";

const getTodayKey = (): DayKey => {
  const day = new Date().getDay();
  const mapping: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return mapping[day];
};

const formatStatus = (status: string | null) => {
  if (!status) return "Unknown";
  return status.replaceAll("_", " ");
};

export default function PlaceDetail() {
  const navigate = useNavigate();
  const { placeId } = useParams<{ placeId: string }>();

  const { data: place, isLoading, isError } = useQuery(
    placeDetailOptions(placeId ?? ""),
  );

  const todayKey = useMemo(() => getTodayKey(), []);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f6f2e9] text-[#24463b]">
        <Navbar />
        <main className="mx-auto max-w-7xl px-6 py-10">
          <p className="text-lg font-semibold">Loading place details...</p>
        </main>
      </div>
    );
  }

  if (isError || !place) {
    return (
      <div className="min-h-screen bg-[#f6f2e9] text-[#24463b]">
        <Navbar  />
        <main className="mx-auto max-w-7xl px-6 py-10">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mb-6 inline-flex items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#24463b] shadow-sm ring-1 ring-[#e4dccb]"
          >
            ← Back
          </button>
          <p className="text-lg font-semibold">Could not load place details.</p>
        </main>
      </div>
    );
  }

  const photoUrl =
    place.place_first_photo_ref && place.place_first_photo_ref.startsWith("http")
      ? place.place_first_photo_ref
      : "/placeholder-place.jpg";

  return (
    <div className="min-h-screen bg-[#f6f2e9] text-[#24463b]">
      <Navbar  />

      <main className="mx-auto max-w-7xl px-6 py-8">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mb-6 inline-flex items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#24463b] shadow-sm ring-1 ring-[#e4dccb] transition hover:bg-[#fbf8f1]"
        >
          ← Back
        </button>

        {/* Top section */}
        <section className="grid gap-5 lg:grid-cols-[1.9fr_0.95fr]">
          {/* Hero */}
          <div className="overflow-hidden rounded-[2rem] bg-white shadow-sm ring-1 ring-[#e7decd]">
            <div className="relative h-[430px]">
              <img
                src={photoUrl}
                alt={place.place_name ?? "Place"}
                className="h-full w-full object-cover"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />

              <div className="absolute left-0 right-0 bottom-0 p-8">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {place.category_name && (
                    <span className="rounded-full bg-[#f2be98] px-3 py-1 text-xs font-bold uppercase tracking-[0.08em] text-white">
                      {place.category_name}
                    </span>
                  )}

                  {place.theme_name && (
                    <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                      {place.theme_name}
                    </span>
                  )}
                </div>

                <h1 className="max-w-3xl text-4xl font-bold leading-tight text-white md:text-5xl">
                  {place.place_name ?? "Unnamed place"}
                </h1>

                <p className="mt-3 max-w-2xl text-base leading-7 text-white/85 md:text-lg">
                  {place.place_description ||
                    "No description available for this place yet."}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3 text-sm text-white/90">
                    <span>{place.place_address ?? "Address unavailable"}</span>
                    {place.status && (
                      <span className="rounded-full bg-white/15 px-3 py-1 font-semibold backdrop-blur-sm">
                        {formatStatus(place.status)}
                      </span>
                    )}
                  </div>

                  {place.place_google_maps_url && (
                    <a
                      href={place.place_google_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 font-semibold text-[#24463b] transition hover:bg-[#f7f2e8]"
                    >
                      Open in Maps →
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right stat cards */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-2">
  {/* Rating card */}
  <div className="relative rounded-[2rem] bg-[#f8f5ee] p-7 shadow-sm ring-1 ring-[#e6dece] lg:col-span-2">
    <div className="absolute right-6 top-4 text-[5.5rem] font-bold leading-none text-[#d8ddd6]">
      {place.place_rating ? Math.round(Number(place.place_rating)) : "—"}
    </div>

    <div className="relative z-10">
      <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-[#dcebdc] text-2xl">
        ★
      </div>

      <p className="text-2xl font-bold text-[#143f34]">Community Rating</p>

      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <p className="text-6xl font-bold leading-none text-[#143f34]">
            {place.place_rating ?? "—"}
          </p>

          <div className="mt-4 flex gap-1 text-[#d8a06f]">
            <span>★</span>
            <span>★</span>
            <span>★</span>
            <span>★</span>
            <span>★</span>
          </div>
        </div>

        <div className="text-right">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#9aa19c]">
            Reviews
          </p>
          <p className="mt-2 text-4xl font-bold text-[#143f34]">
            {place.place_total_reviews ?? "0"}
          </p>
        </div>
      </div>
    </div>
  </div>

  {/* Hours card */}
  <div className="relative rounded-[2rem] bg-[#5f7b5f] p-7 text-white shadow-sm">

    <div className="relative z-10">
      <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-white/20 text-2xl backdrop-blur-sm">
        🕒
      </div>

      <p className="max-w-[10rem] text-lg font-bold leading-tight">
        {place.hours?.[todayKey] ?? "Not available"}
      </p>

      <p className="mt-5 text-sm font-semibold uppercase tracking-[0.16em] text-white/75">
        Today&apos;s Hours
      </p>
    </div>
  </div>

  {/* Suburb card */}
  <div className="relative rounded-[2rem] bg-[#efbf9c] p-7 text-[#5b3825] shadow-sm">
  

    <div className="relative z-10">
      <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-white/30 text-2xl">
        📍
      </div>

      <p className="max-w-[10rem] text-lg font-bold leading-tight">
        {place.locality_name ?? "Unknown"}
      </p>

      <p className="mt-5 text-sm font-semibold uppercase tracking-[0.16em] text-[#8b5d44]">
        Suburb
      </p>

      <p className="mt-2 text-2xl font-semibold">{place.postcode ?? ""}</p>
    </div>
  </div>
</div>
        </section>

        <section className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
  {/* Left column */}
  <div className="space-y-6">
    {/* Mood tags */}
    <div className="rounded-[2rem] bg-white p-7 shadow-sm ring-1 ring-[#e7decd]">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a7b52]">
        Place vibe
      </p>
      <h2 className="mt-3 text-2xl font-bold">Mood tags</h2>

      {place.mood_tags?.length ? (
        <div className="mt-6 flex flex-wrap gap-4">
          {place.mood_tags.map((tag) => (
            <div
              key={tag.tag_name}
              className="flex min-w-[190px] items-center justify-between rounded-[1.5rem] bg-[#fbf8f1] px-4 py-4 ring-1 ring-[#ece3d3]"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm ring-1 ring-[#ece3d3]">
                  {getMoodEmoji(tag.tag_name)}
                </div>

                <div>
                  <p className="text-base font-bold capitalize text-[#24463b]">
                    {tag.tag_name}
                  </p>
                  <p className="text-xs uppercase tracking-[0.1em] text-[#8a918d]">
                    mood
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p className="text-2xl font-bold text-[#24463b]">
                  {tag.count}
                </p>
                <p className="text-xs uppercase tracking-[0.08em] text-[#8a918d]">
                  votes
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-6 rounded-[1.5rem] border border-dashed border-[#ded5c5] bg-[#fbf8f1] px-6 py-8 text-center">
          <p className="font-semibold text-[#5b6460]">No mood tags yet</p>
          <p className="mt-2 text-sm text-[#8a918d]">
            Be the first to share how this place feels.
          </p>
        </div>
      )}
    </div>

    {/* Opening hours directly under mood tags */}
    <div className="rounded-[2rem] bg-white p-7 shadow-sm ring-1 ring-[#e7decd]">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a7b52]">
        Opening hours
      </p>

      <div className="mt-5 overflow-hidden rounded-[1.5rem] bg-[#fbf8f1] ring-1 ring-[#eee5d5]">
        {dayLabels.map((dayKey, index) => (
          <div
            key={dayKey}
            className={`flex items-center justify-between px-5 py-4 ${
              dayKey === todayKey ? "bg-[#edf4ee]" : ""
            } ${index !== dayLabels.length - 1 ? "border-b border-[#ece3d3]" : ""}`}
          >
            <span className="font-semibold text-[#24463b]">
              {weekdayLabels[dayKey]}
            </span>
            <span className="text-[#5f6a65]">
              {place.hours?.[dayKey] ?? "Not available"}
            </span>
          </div>
        ))}
      </div>
    </div>
  </div>

  {/* Right column */}
  <div className="rounded-[2rem] bg-white p-7 shadow-sm ring-1 ring-[#e7decd]">
    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a7b52]">
      Nearby amenities
    </p>

    <div className="mt-5 space-y-6">
      <div>
        <h3 className="text-lg font-bold">Public toilets</h3>

        {place.nearby_amenities?.public_toilets?.length ? (
          <div className="mt-3 space-y-3">
            {place.nearby_amenities.public_toilets
              .slice(0, 3)
              .map((toilet) => (
                <div
                  key={toilet.toilet_id}
                  className="rounded-[1.25rem] bg-[#fbf8f1] p-4"
                >
                  <p className="font-semibold text-[#24463b]">
                    {toilet.address ?? "Public toilet"}
                  </p>
                  <p className="mt-1 text-sm text-[#6b726d]">
                    {toilet.distance_m != null
                      ? `${toilet.distance_m} m away`
                      : "Distance unavailable"}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-2">
                    {toilet.wheelchair && (
                      <span className="rounded-full bg-[#e8efe8] px-3 py-1 text-xs font-semibold text-[#1f5b45]">
                        Wheelchair accessible
                      </span>
                    )}
                    {toilet.baby_facil && (
                      <span className="rounded-full bg-[#f0ebde] px-3 py-1 text-xs font-semibold text-[#7a6847]">
                        Baby facilities
                      </span>
                    )}
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-[#6b726d]">
            No nearby public toilets found.
          </p>
        )}
      </div>

      <div>
        <h3 className="text-lg font-bold">Street furniture</h3>

        {place.nearby_amenities?.street_furniture?.length ? (
          <div className="mt-3 space-y-3">
            {place.nearby_amenities.street_furniture
              .slice(0, 3)
              .map((item) => (
                <div
                  key={item.gis_id}
                  className="rounded-[1.25rem] bg-[#fbf8f1] p-4"
                >
                  <p className="font-semibold capitalize text-[#24463b]">
                    {item.asset_type ?? "Street furniture"}
                  </p>
                  <p className="mt-1 text-sm text-[#6b726d]">
                    {item.distance_m != null
                      ? `${item.distance_m} m away`
                      : "Distance unavailable"}
                  </p>
                </div>
              ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-[#6b726d]">
            No nearby street furniture found.
          </p>
        )}
      </div>
    </div>
  </div>
</section>

      </main>
    </div>
  );
}